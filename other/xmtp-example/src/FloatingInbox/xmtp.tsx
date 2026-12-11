import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getBytes, type Signer as EthersSigner } from "ethers";
import {
  Client,
  IdentifierKind,
  type ClientOptions,
  type Identifier,
  type Signer as XmtpSigner,
  type XmtpEnv,
} from "@xmtp/browser-sdk";

export type XmtpClient = Client;
export type XmtpDm = Awaited<
  ReturnType<XmtpClient["conversations"]["listDms"]>
>[number];
export type XmtpMessage = Awaited<ReturnType<XmtpDm["messages"]>>[number];

/** A direct message conversation together with the peer's wallet address. */
export interface ConversationEntry {
  id: string;
  dm: XmtpDm;
  peerAddress: string;
  createdAt: Date;
}

/** Marker used by the UI for "compose the first message of a new conversation". */
export const NEW_CONVERSATION = "new" as const;
export type SelectedConversation =
  | ConversationEntry
  | typeof NEW_CONVERSATION
  | null;

const XMTP_ENVS: readonly XmtpEnv[] = [
  "local",
  "dev",
  "production",
  "testnet-staging",
  "testnet-dev",
  "testnet",
  "mainnet",
];

/** Network the inbox talks to. Set VITE_XMTP_ENV to change it, defaults to "production". */
export const getEnv = (): XmtpEnv => {
  const configured = import.meta.env.VITE_XMTP_ENV as string | undefined;
  return XMTP_ENVS.find((env) => env === configured) ?? "production";
};

const toEthereumIdentifier = (address: string): Identifier => ({
  identifier: address.toLowerCase(),
  identifierKind: IdentifierKind.Ethereum,
});

const toError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error));

const byNewest = (a: ConversationEntry, b: ConversationEntry): number =>
  b.createdAt.getTime() - a.createdAt.getTime();

interface XmtpContextValue {
  client: XmtpClient | null;
  isLoading: boolean;
  error: Error | null;
  initialize: (signer: EthersSigner) => Promise<void>;
  disconnect: () => Promise<void>;
}

const XmtpContext = createContext<XmtpContextValue | null>(null);

export function XmtpProvider({ children }: { children: ReactNode }): JSX.Element {
  const [client, setClient] = useState<XmtpClient | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<Error | null>(null);
  const clientRef = useRef<XmtpClient | null>(null);
  const initializing = useRef<boolean>(false);

  const initialize = useCallback(async (signer: EthersSigner): Promise<void> => {
    if (clientRef.current || initializing.current) return;
    initializing.current = true;
    setIsLoading(true);
    setError(null);
    try {
      const address = await signer.getAddress();
      const xmtpSigner: XmtpSigner = {
        type: "EOA",
        getIdentifier: () => toEthereumIdentifier(address),
        signMessage: async (message: string) =>
          getBytes(await signer.signMessage(message)),
      };
      const options: ClientOptions = { env: getEnv() };
      const created = await Client.create<[]>(xmtpSigner, {
        ...options,
        codecs: [],
      });
      clientRef.current = created;
      setClient(created);
    } catch (e) {
      setError(toError(e));
    } finally {
      initializing.current = false;
      setIsLoading(false);
    }
  }, []);

  const disconnect = useCallback(async (): Promise<void> => {
    const current = clientRef.current;
    clientRef.current = null;
    setClient(null);
    current?.close();
  }, []);

  const value = useMemo(
    () => ({ client, isLoading, error, initialize, disconnect }),
    [client, isLoading, error, initialize, disconnect]
  );

  return <XmtpContext.Provider value={value}>{children}</XmtpContext.Provider>;
}

export function useClient(): XmtpContextValue {
  const context = useContext(XmtpContext);
  if (!context) {
    throw new Error("useClient must be used inside <XmtpProvider>");
  }
  return context;
}

/** The connected wallet address, lower-cased. */
export const getClientAddress = (client: XmtpClient | null): string | undefined =>
  client?.accountIdentifier?.identifier.toLowerCase();

const resolvePeers = async (
  client: XmtpClient,
  dms: XmtpDm[]
): Promise<ConversationEntry[]> => {
  const peerInboxIds = await Promise.all(dms.map((dm) => dm.peerInboxId()));
  const uniqueInboxIds = [...new Set(peerInboxIds)];
  const states =
    uniqueInboxIds.length > 0
      ? await client.preferences.fetchInboxStates(uniqueInboxIds)
      : [];
  const addressByInbox = new Map<string, string>();
  for (const state of states) {
    const ethereum = state.accountIdentifiers.find(
      (identifier) => identifier.identifierKind === IdentifierKind.Ethereum
    );
    if (ethereum) addressByInbox.set(state.inboxId, ethereum.identifier);
  }
  return dms.map((dm, index) => ({
    id: dm.id,
    dm,
    peerAddress: addressByInbox.get(peerInboxIds[index]) ?? peerInboxIds[index],
    createdAt: dm.createdAt ?? new Date(),
  }));
};

/** Lists the direct messages of the client and keeps the list current while mounted. */
export function useConversations(): {
  conversations: ConversationEntry[];
  isLoading: boolean;
  error: Error | null;
} {
  const { client } = useClient();
  const [conversations, setConversations] = useState<ConversationEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!client) {
      setConversations([]);
      return;
    }
    let cancelled = false;
    let stream: { end: () => Promise<unknown> } | undefined;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        await client.conversations.sync();
        const entries = await resolvePeers(
          client,
          await client.conversations.listDms()
        );
        if (cancelled) return;
        setConversations(entries.sort(byNewest));
        const opened = await client.conversations.streamDms({
          onValue: async (dm) => {
            const [entry] = await resolvePeers(client, [dm]);
            if (cancelled) return;
            setConversations((previous) =>
              previous.some((existing) => existing.id === entry.id)
                ? previous
                : [entry, ...previous].sort(byNewest)
            );
          },
          onError: (streamError) => setError(streamError),
        });
        if (cancelled) {
          await opened.end();
        } else {
          stream = opened;
        }
      } catch (e) {
        if (!cancelled) setError(toError(e));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
      void stream?.end();
    };
  }, [client]);

  return { conversations, isLoading, error };
}

/** Whether the address has an XMTP identity that can receive direct messages. */
export function useCanMessage(): {
  canMessage: (address: string) => Promise<boolean>;
} {
  const { client } = useClient();
  const canMessage = useCallback(
    async (address: string): Promise<boolean> => {
      if (!client) return false;
      const identifier = toEthereumIdentifier(address);
      const result = await client.canMessage([identifier]);
      return result.get(identifier.identifier) === true;
    },
    [client]
  );
  return { canMessage };
}

/** Opens (or reuses) the direct message with an address and sends the first message. */
export function useStartConversation(): {
  startConversation: (
    address: string,
    message: string
  ) => Promise<ConversationEntry>;
} {
  const { client } = useClient();
  const startConversation = useCallback(
    async (address: string, message: string): Promise<ConversationEntry> => {
      if (!client) throw new Error("XMTP client is not connected");
      const dm = await client.conversations.createDmWithIdentifier(
        toEthereumIdentifier(address)
      );
      await dm.sendText(message);
      return {
        id: dm.id,
        dm,
        peerAddress: address,
        createdAt: dm.createdAt ?? new Date(),
      };
    },
    [client]
  );
  return { startConversation };
}

/** Loads the messages of a conversation and appends new ones as they arrive. */
export function useMessages(conversation: ConversationEntry): {
  messages: XmtpMessage[];
  isLoading: boolean;
  error: Error | null;
  sendMessage: (text: string) => Promise<void>;
} {
  const { dm } = conversation;
  const [messages, setMessages] = useState<XmtpMessage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;
    let stream: { end: () => Promise<unknown> } | undefined;
    setMessages([]);
    setIsLoading(true);
    setError(null);

    const load = async () => {
      try {
        await dm.sync();
        const history = await dm.messages();
        if (cancelled) return;
        setMessages(history);
        const opened = await dm.stream({
          onValue: (message) => {
            if (cancelled) return;
            setMessages((previous) =>
              previous.some((existing) => existing.id === message.id)
                ? previous
                : [...previous, message]
            );
          },
          onError: (streamError) => setError(streamError),
        });
        if (cancelled) {
          await opened.end();
        } else {
          stream = opened;
        }
      } catch (e) {
        if (!cancelled) setError(toError(e));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
      void stream?.end();
    };
  }, [dm]);

  const sendMessage = useCallback(
    async (text: string): Promise<void> => {
      await dm.sendText(text);
    },
    [dm]
  );

  return { messages, isLoading, error, sendMessage };
}

import React, { useEffect } from "react";
import {
  ConversationEntry,
  getClientAddress,
  useClient,
  useConversations,
} from "./xmtp";

interface ListConversationsProps {
  searchTerm: string;
  selectConversation: (conversation: ConversationEntry) => void;
  onConversationFound: (found: boolean) => void;
  isPWA?: boolean;
  isConsent?: boolean;
}

export const ListConversations: React.FC<ListConversationsProps> = ({
  searchTerm,
  selectConversation,
  onConversationFound,
  isPWA = false,
  isConsent = false,
}) => {
  const { client } = useClient();
  const { conversations, isLoading, error } = useConversations();

  const styles: { [key: string]: React.CSSProperties } = {
    conversationListItem: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      margin: "0px",
      border: "0px",
      borderBottom: "1px solid #e0e0e0",
      cursor: "pointer",
      backgroundColor: "#f0f0f0",
      padding: isPWA ? "15px" : "10px",
      transition: "background-color 0.3s ease",
    },
    conversationDetails: {
      display: "flex",
      flexDirection: "column",
      alignItems: "flex-start",
      width: "75%",
      marginLeft: isPWA ? "15px" : "10px",
      overflow: "hidden",
    },
    conversationName: {
      fontSize: isPWA ? "20px" : "16px",
      fontWeight: "bold",
    },
    messagePreview: {
      fontSize: isPWA ? "18px" : "14px",
      color: "#666",
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
    },
    conversationTimestamp: {
      fontSize: isPWA ? "16px" : "12px",
      color: "#999",
      width: "25%",
      textAlign: "right",
      display: "flex",
      flexDirection: "column",
      alignItems: "flex-end",
      justifyContent: "space-between",
    },
  };

  const filteredConversations = conversations.filter(
    (conversation) =>
      conversation.peerAddress
        .toLowerCase()
        .includes(searchTerm.toLowerCase()) &&
      conversation.peerAddress.toLowerCase() !== getClientAddress(client)
  );

  useEffect(() => {
    if (filteredConversations.length > 0) {
      onConversationFound(true);
    }
  }, [filteredConversations, onConversationFound]);

  return (
    <>
      {isLoading && conversations.length === 0 && (
        <small>Loading conversations...</small>
      )}
      {error && <small>Could not load conversations: {error.message}</small>}
      {filteredConversations.map((conversation) => (
        <li
          key={conversation.id}
          style={styles.conversationListItem}
          onClick={() => {
            selectConversation(conversation);
          }}
        >
          <div style={styles.conversationDetails}>
            <span style={styles.conversationName}>
              {conversation.peerAddress.substring(0, 6) +
                "..." +
                conversation.peerAddress.substring(
                  conversation.peerAddress.length - 4
                )}
            </span>
            <span style={styles.messagePreview}>...</span>
          </div>
          <div style={styles.conversationTimestamp}>
            {getRelativeTimeLabel(conversation.createdAt)}
          </div>
        </li>
      ))}
    </>
  );
};

const getRelativeTimeLabel = (dateString: Date): string => {
  const diff = new Date().getTime() - dateString.getTime();
  const diffMinutes = Math.floor(diff / 1000 / 60);
  const diffHours = Math.floor(diff / 1000 / 60 / 60);
  const diffDays = Math.floor(diff / 1000 / 60 / 60 / 24);
  const diffWeeks = Math.floor(diff / 1000 / 60 / 60 / 24 / 7);

  if (diffMinutes < 60)
    return `${diffMinutes} minute${diffMinutes > 1 ? "s" : ""} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? "s" : ""} ago`;
  return `${diffWeeks} week${diffWeeks > 1 ? "s" : ""} ago`;
};

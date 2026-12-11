import React, { useRef, useEffect } from "react";
import { MessageInput } from "./MessageInput";
import { ConversationEntry, useMessages } from "./xmtp";
import MessageItem from "./MessageItem";

interface MessageContainerProps {
  conversation: ConversationEntry;
  isPWA?: boolean;
  isContained?: boolean;
}

export const MessageContainer: React.FC<MessageContainerProps> = ({
  conversation,
  isPWA = false,
  isContained = false,
}) => {
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { messages, isLoading, error, sendMessage } = useMessages(conversation);

  const styles: { [key: string]: React.CSSProperties } = {
    messagesContainer: {
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      height: "100%",
      fontSize: isPWA ? "1.2em" : ".9em",
    },
    loadingText: {
      textAlign: "center",
    },
    messagesList: {
      paddingLeft: "5px",
      paddingRight: "5px",
      margin: "0px",
      alignItems: "flex-start",
      flexGrow: 1,
      display: "flex",
      flexDirection: "column",
      overflowY: "auto",
    },
  };

  const handleSendMessage = async (newMessage: string) => {
    if (!newMessage.trim()) {
      alert("empty message");
      return;
    }
    try {
      await sendMessage(newMessage);
    } catch (sendError) {
      console.error(sendError);
      alert("Could not send the message, please try again");
    }
  };

  useEffect(() => {
    if (!isContained)
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div style={styles.messagesContainer}>
      {isLoading ? (
        <small style={styles.loadingText}>Loading messages...</small>
      ) : error && messages.length === 0 ? (
        <small style={styles.loadingText}>
          Could not load messages: {error.message}
        </small>
      ) : (
        <>
          <ul style={styles.messagesList}>
            {messages.map((message) => (
              <MessageItem
                isPWA={isPWA}
                key={message.id}
                message={message}
              />
            ))}
            <div ref={messagesEndRef} />
          </ul>
          <MessageInput
            isPWA={isPWA}
            onSendMessage={(msg: string) => {
              handleSendMessage(msg);
            }}
          />
        </>
      )}
    </div>
  );
};

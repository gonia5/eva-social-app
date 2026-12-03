import React from 'react';
import { useEva } from '../context/EvaContext';
import { MessagesScreen } from './MessagesScreen';
import { DirectChatView } from './DirectChatView';

export const ChatScreen: React.FC = () => {
  const { activeChatId, activeChatUser, goBack } = useEva();

  if (activeChatId || activeChatUser) {
    return (
      <DirectChatView
        onBack={() => {
          goBack();
        }}
      />
    );
  }

  return <MessagesScreen />;
};

export { MessagesScreen } from './MessagesScreen';
export { DirectChatView, DirectChat } from './DirectChatView';
export { isNotificationPayload, parseSharedMedia, cleanCorruptedChatStorage } from '../lib/chatUtils';

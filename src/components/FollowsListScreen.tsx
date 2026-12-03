import React from 'react';
import { FollowListModal, FollowListModalProps } from './FollowListModal';

export const FollowsListScreen: React.FC<FollowListModalProps> = (props) => {
  return <FollowListModal {...props} />;
};

export default FollowsListScreen;
export { FollowListModal };

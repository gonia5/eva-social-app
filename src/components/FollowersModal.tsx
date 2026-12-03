import React from 'react';
import { FollowListModal, FollowListModalProps } from './FollowListModal';

export const FollowersModal: React.FC<FollowListModalProps> = (props) => {
  return <FollowListModal {...props} />;
};

export default FollowersModal;
export { FollowListModal };

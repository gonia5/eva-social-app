import React from 'react';
import { ProfileScreen } from './ProfileScreen';
import { EvaUser } from '../types';

export interface UserProfileModalProps {
  user?: EvaUser;
  isOpen?: boolean;
  onClose?: () => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({ user }) => {
  return <ProfileScreen viewUser={user} />;
};

export default UserProfileModal;
export { ProfileScreen };

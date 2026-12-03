import React, { createContext, useState, useContext, useRef, useCallback } from 'react';

export interface UploadStatus {
  isUploading: boolean;
  progress: number;
  type: 'post' | 'reel' | null;
}

export interface UploadContextType {
  uploadStatus: UploadStatus;
  startUpload: (type: 'post' | 'reel') => void;
  updateProgress: (progress: number) => void;
  finishUpload: () => void;
  cancelUpload: () => void;
}

export const UploadContext = createContext<UploadContextType>({
  uploadStatus: { isUploading: false, progress: 0, type: null },
  startUpload: () => {},
  updateProgress: () => {},
  finishUpload: () => {},
  cancelUpload: () => {},
});

export const UploadProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>({
    isUploading: false,
    progress: 0,
    type: null,
  });
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const startUpload = useCallback((type: 'post' | 'reel') => {
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    setUploadStatus({ isUploading: true, progress: 10, type });
  }, []);

  const updateProgress = useCallback((progress: number) => {
    setUploadStatus((prev) => ({ ...prev, progress }));
  }, []);

  const finishUpload = useCallback(() => {
    setUploadStatus((prev) => ({ ...prev, progress: 100 }));
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
    }
    finishTimerRef.current = setTimeout(() => {
      setUploadStatus({ isUploading: false, progress: 0, type: null });
      finishTimerRef.current = null;
    }, 2000); // Hide after 2s
  }, []);

  const cancelUpload = useCallback(() => {
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    setUploadStatus({ isUploading: false, progress: 0, type: null });
  }, []);

  return (
    <UploadContext.Provider
      value={{
        uploadStatus,
        startUpload,
        updateProgress,
        finishUpload,
        cancelUpload,
      }}
    >
      {children}
    </UploadContext.Provider>
  );
};

export const useUpload = () => useContext(UploadContext);
export default UploadContext;

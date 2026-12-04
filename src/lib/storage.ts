export interface StorageAdapter {
  provider: string;
  createUpload(input: {
    key: string;
    name: string;
    mimeType: string;
    sizeBytes: number;
  }): Promise<{
    uploadUrl: string | null;
    storageKey: string;
  }>;
  createDownload(input: {
    storageKey: string;
  }): Promise<{
    downloadUrl: string | null;
  }>;
}

export class PendingStorageAdapter implements StorageAdapter {
  provider = "pending";

  async createUpload(_input: { key: string }) {
    return {
      uploadUrl: null,
      storageKey: _input.key,
    };
  }

  async createDownload(_input: { storageKey: string }) {
    void _input;
    return {
      downloadUrl: null,
    };
  }
}

export function getStorageAdapter(): StorageAdapter {
  return new PendingStorageAdapter();
}

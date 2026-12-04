type UploadStatus = {
  complete: boolean;
  uploadedBytes: number;
};

async function getUploadStatus(fileId: string): Promise<UploadStatus> {
  const response = await fetch(`/api/files/${fileId}/upload`, {
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "No se pudo consultar la carga.");
  }
  if (
    typeof data.complete !== "boolean" ||
    typeof data.uploadedBytes !== "number"
  ) {
    throw new Error("Google Drive devolvió un estado de carga inválido.");
  }
  return data;
}

async function uploadChunkWithRecovery(
  fileId: string,
  file: File,
  offset: number,
  chunk: Blob,
  contentRange: string,
): Promise<UploadStatus> {
  let lastError = new Error("No se pudo cargar el archivo.");
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(`/api/files/${fileId}/upload`, {
        method: "POST",
        headers: { "Content-Range": contentRange },
        body: chunk,
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "No se pudo cargar el archivo.");
      }
      if (
        typeof data.complete !== "boolean" ||
        typeof data.uploadedBytes !== "number"
      ) {
        throw new Error("Google Drive devolvió un progreso inválido.");
      }
      if (!data.complete && data.uploadedBytes <= offset) {
        throw new Error("La carga no avanzó.");
      }
      return data;
    } catch (uploadError) {
      lastError =
        uploadError instanceof Error
          ? uploadError
          : new Error("No se pudo cargar el archivo.");
    }

    try {
      const status = await getUploadStatus(fileId);
      if (
        status.uploadedBytes < offset ||
        status.uploadedBytes > file.size
      ) {
        throw new Error("Google Drive devolvió un rango de carga inválido.");
      }
      if (status.complete || status.uploadedBytes > offset) return status;
    } catch (statusError) {
      lastError =
        statusError instanceof Error ? statusError : lastError;
    }
  }
  throw lastError;
}

export async function uploadFileToGoogleDrive(
  fileId: string,
  file: File,
  onProgress: (progress: number) => void,
) {
  const chunkSize = 4 * 1024 * 1024;
  let offset = 0;
  let complete = false;
  while (!complete) {
    const end = Math.min(offset + chunkSize, file.size);
    const chunk = file.slice(offset, end);
    const result = await uploadChunkWithRecovery(
      fileId,
      file,
      offset,
      chunk,
      `bytes ${offset}-${end - 1}/${file.size}`,
    );
    complete = result.complete;
    offset = result.uploadedBytes;
    onProgress(
      Math.min(100, Math.round((offset / file.size) * 100)),
    );
  }
}

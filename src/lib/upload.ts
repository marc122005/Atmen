/** Sends a file straight to storage. Not `fetch`, because that can't tell how much has been sent. */
export const sendFile = (
  url: string,
  file: File,
  onProgress: (fraction: number) => void,
) =>
  new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const fail = () => reject(new Error("Upload failed"));
    request.open("PUT", url);
    request.setRequestHeader("Content-Type", file.type);
    request.upload.onprogress = ({ loaded, total }) =>
      onProgress(total ? loaded / total : 0);
    request.onload = () => (request.status < 300 ? resolve() : fail());
    request.onerror = fail;
    request.onabort = fail;
    request.send(file);
  });

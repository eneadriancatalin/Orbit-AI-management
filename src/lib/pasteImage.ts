import { api } from "@/services/backend";

/**
 * The image in a paste (e.g. a screenshot copied with Win+Shift+S), saved as
 * a file the agent can read. Returns its path, or null when the paste holds
 * no image (then the normal text paste goes ahead).
 */
export function pastedImage(e: ClipboardEvent): Promise<string> | null {
  const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
  if (!file) return null;
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  }).then((data) => api.pasteImage(data, file.type.split("/")[1] ?? "png"));
}

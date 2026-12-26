// File size is part of the model identity shown to a user, along with its ID and bounds.
// Keep the same IEC units in search, upload, preview and submission.
export function formatFileSize(bytes) {
  if (!Number.isSafeInteger(bytes) || bytes < 0) return '大小未知'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' KiB'
  return (bytes / 1024 ** 2).toFixed(2) + ' MiB'
}

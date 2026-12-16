function sanitizeZipFilenamePart(name?: string | null): string {
  const cleaned = (name || '')
    .trim()
    .replace(/[\\/:*?"<>|\r\n\t]+/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '');
  return cleaned || 'customer_documents';
}

function parseFilenameFromHeader(disposition: string | null): string | null {
  if (!disposition) return null;
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (utf8Match && utf8Match[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      // Fallback to plain filename
    }
  }
  const plainMatch = /filename="?([^";]+)"?/i.exec(disposition);
  return plainMatch && plainMatch[1] ? plainMatch[1].trim() : null;
}

export async function downloadCustomerDocumentsZip({
  appId,
  customerName,
  accessToken,
}: {
  appId: number;
  customerName?: string | null;
  accessToken?: string | null;
}): Promise<string> {
  let token = accessToken || localStorage.getItem('access_token') || '';
  const url = `/api/v1/applications/${appId}/documents/download-zip`;

  const doFetch = (authToken: string) =>
    fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
    });

  let response = await doFetch(token);
  if (response.status === 401) {
    const refreshRes = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      credentials: 'include',
    });
    if (refreshRes.ok) {
      const refreshData = await refreshRes.json().catch(() => null);
      if (refreshData?.access_token) {
        token = refreshData.access_token;
        localStorage.setItem('access_token', token);
        response = await doFetch(token);
      }
    }
  }

  if (!response.ok) {
    let errMsg = 'Failed to download documents ZIP';
    try {
      const errBody = await response.json();
      if (typeof errBody?.detail === 'string') errMsg = errBody.detail;
    } catch {
      // Ignore parse failure
    }
    throw new Error(errMsg);
  }

  const blob = await response.blob();
  const serverFilename = parseFilenameFromHeader(response.headers.get('Content-Disposition'));
  const downloadFilename = serverFilename || `${sanitizeZipFilenamePart(customerName)}.zip`;

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = downloadFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

  return downloadFilename;
}

/**
 * Links that Qortal Hub chat shows as a player instead of as text.
 * Hub ends the link at the first space, "<" or ">" and splits it at "&" and
 * "=", so every value is encoded completely.
 */
const encode = (value) => encodeURIComponent(String(value)).replace(/[!'()*]/g, (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase());

/** @returns {string} empty when the video has no complete QDN address */
export function videoChatLink(video) {
  const { service, name, identifier } = video || {};
  if (!service || !name || !identifier) return '';
  const mime = /^video\/[a-z0-9.+-]+$/i.test(String(video.mime || '')) ? video.mime : 'video/mp4';
  return 'qortal://use-embed/VIDEO?' + [
    ['name', name],
    ['identifier', identifier],
    ['service', service],
    ['mimeType', mime],
    ['fileName', video.filename || identifier + '.mp4']
  ].map(([key, value]) => key + '=' + encode(value)).join('&');
}

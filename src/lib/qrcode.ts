/** Gera o QR Code (data URL PNG) de um Pix copia e cola. */
export async function qrCodePix(pixCopiaCola: string): Promise<string> {
  const { default: QRCode } = await import('qrcode')
  return QRCode.toDataURL(pixCopiaCola, { errorCorrectionLevel: 'M', margin: 2, width: 320 })
}

export function baixarDataUrl(dataUrl: string, nome: string) {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = nome
  a.click()
}

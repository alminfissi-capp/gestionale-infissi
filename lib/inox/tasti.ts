// Le frecce e Canc spostano/cancellano il tubo scelto solo se il fuoco non e' su un campo o un comando:
// dopo «Ruota» le frecce devono far scorrere la colonna, Backspace non deve cancellare il tubo. Puro.
const COMANDI = new Set(['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'])

export function tastiAlDisegno(tagAttivo: string | undefined): boolean {
  return !COMANDI.has((tagAttivo ?? '').toUpperCase())
}

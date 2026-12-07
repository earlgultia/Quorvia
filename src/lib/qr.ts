const VERSION = 5
const SIZE = VERSION * 4 + 17
const DATA_CODEWORDS = 108
const ECC_CODEWORDS = 26

function multiply(left: number, right: number) {
  let result = 0
  while (right > 0) {
    if (right & 1) result ^= left
    left <<= 1
    if (left & 0x100) left ^= 0x11d
    right >>>= 1
  }
  return result
}

function errorCorrection(data: number[]) {
  let generator = [1]
  let root = 1
  for (let i = 0; i < ECC_CODEWORDS; i += 1) {
    const next = Array(generator.length + 1).fill(0)
    generator.forEach((coefficient, index) => {
      next[index] ^= coefficient
      next[index + 1] ^= multiply(coefficient, root)
    })
    generator = next
    root = multiply(root, 2)
  }
  const remainder = Array(ECC_CODEWORDS).fill(0)
  data.forEach(value => {
    const factor = value ^ remainder[0]
    remainder.shift()
    remainder.push(0)
    for (let i = 0; i < ECC_CODEWORDS; i += 1) remainder[i] ^= multiply(generator[i + 1], factor)
  })
  return remainder
}

function appendBits(target: number[], value: number, count: number) {
  for (let bit = count - 1; bit >= 0; bit -= 1) target.push((value >>> bit) & 1)
}

function formatBits(mask: number) {
  const data = (1 << 3) | mask // Error correction level L.
  let remainder = data << 10
  for (let bit = 14; bit >= 10; bit -= 1) if ((remainder >>> bit) & 1) remainder ^= 0x537 << (bit - 10)
  return ((data << 10) | remainder) ^ 0x5412
}

/** Creates a QR Code Model 2, version 5-L matrix for short attendance links. */
export function makeQrMatrix(value: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(value)]
  if (bytes.length > 106) throw new Error('QR link is too long to encode.')
  const bits: number[] = []
  appendBits(bits, 0b0100, 4)
  appendBits(bits, bytes.length, 8)
  bytes.forEach(byte => appendBits(bits, byte, 8))
  const capacity = DATA_CODEWORDS * 8
  appendBits(bits, 0, Math.min(4, capacity - bits.length))
  while (bits.length % 8 !== 0) bits.push(0)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((result, bit) => (result << 1) | bit, 0))
  for (let pad = 0; data.length < DATA_CODEWORDS; pad += 1) data.push(pad % 2 === 0 ? 0xec : 0x11)
  const codewords = [...data, ...errorCorrection(data)]
  const matrix: (boolean | null)[][] = Array.from({ length: SIZE }, () => Array(SIZE).fill(null))

  const setFunction = (x: number, y: number, dark: boolean) => { if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) matrix[y][x] = dark }
  const finder = (centerX: number, centerY: number) => {
    for (let dy = -1; dy <= 7; dy += 1) for (let dx = -1; dx <= 7; dx += 1) {
      const distance = Math.max(Math.abs(dx - 3), Math.abs(dy - 3))
      setFunction(centerX + dx, centerY + dy, dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6 && (distance === 3 || distance <= 1))
    }
  }
  finder(0, 0); finder(SIZE - 7, 0); finder(0, SIZE - 7)

  for (let i = 8; i < SIZE - 8; i += 1) {
    if (matrix[6][i] === null) setFunction(i, 6, i % 2 === 0)
    if (matrix[i][6] === null) setFunction(6, i, i % 2 === 0)
  }
  for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) {
    setFunction(30 + dx, 30 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
  }
  const format = formatBits(0)
  for (let i = 0; i <= 5; i += 1) setFunction(8, i, ((format >>> i) & 1) !== 0)
  setFunction(8, 7, ((format >>> 6) & 1) !== 0)
  setFunction(8, 8, ((format >>> 7) & 1) !== 0)
  setFunction(7, 8, ((format >>> 8) & 1) !== 0)
  for (let i = 9; i < 15; i += 1) setFunction(14 - i, 8, ((format >>> i) & 1) !== 0)
  for (let i = 0; i < 8; i += 1) setFunction(SIZE - 1 - i, 8, ((format >>> i) & 1) !== 0)
  for (let i = 8; i < 15; i += 1) setFunction(8, SIZE - 15 + i, ((format >>> i) & 1) !== 0)
  setFunction(8, SIZE - 8, true)

  let bitIndex = 0
  let upward = true
  for (let right = SIZE - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let offset = 0; offset < SIZE; offset += 1) {
      const y = upward ? SIZE - 1 - offset : offset
      for (let column = 0; column < 2; column += 1) {
        const x = right - column
        if (matrix[y][x] !== null) continue
        const source = bitIndex < codewords.length * 8 ? (codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1 : 0
        bitIndex += 1
        const masked = source ^ ((x + y) % 2 === 0 ? 1 : 0)
        setFunction(x, y, masked !== 0)
      }
    }
    upward = !upward
  }
  return matrix.map(row => row.map(value => value ?? false))
}

export function uuidToShortId(uuid: string) {
  const hex = uuid.replaceAll('-', '')
  const bytes = hex.match(/.{2}/g)?.map(pair => Number.parseInt(pair, 16)) ?? []
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function shortIdToUuid(value: string) {
  const base64 = value.replaceAll('-', '+').replaceAll('_', '/')
  const bytes = Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), char => char.charCodeAt(0))
  if (bytes.length !== 16) throw new Error('Invalid attendance link.')
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

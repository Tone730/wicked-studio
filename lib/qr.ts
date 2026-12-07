import qrcodeFactory from "./qrcode-generator";

export type QrErrorCorrection = "L" | "M" | "Q" | "H";

type QrCode = {
  addData: (data: string, mode?: string) => void;
  make: () => void;
  getModuleCount: () => number;
  isDark: (row: number, col: number) => boolean;
};

type QrFactory = {
  (typeNumber: number, errorCorrectionLevel: QrErrorCorrection): QrCode;
  stringToBytes: (value: string) => number[];
  stringToBytesFuncs: Record<string, (value: string) => number[]>;
};

const factory = qrcodeFactory as unknown as QrFactory;

// The library's default byte mode is Shift-JIS-ish. Use UTF-8 so URLs with
// query strings and non-Latin text encode correctly in every scanner.
factory.stringToBytes = factory.stringToBytesFuncs["UTF-8"];

export type EncodedQr = {
  matrix: boolean[][];
  modules: number;
  version: number;
  errorCorrection: QrErrorCorrection;
};

export function encodeQr(text: string, errorCorrection: QrErrorCorrection): EncodedQr {
  const qr = factory(0, errorCorrection);
  qr.addData(text);
  qr.make();
  const modules = qr.getModuleCount();
  const version = (modules - 17) / 4;
  const matrix = Array.from({ length: modules }, (_, row) =>
    Array.from({ length: modules }, (_, col) => qr.isDark(row, col)),
  );
  return { matrix, modules, version, errorCorrection };
}

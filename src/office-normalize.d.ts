export interface OfficePreviewSource {
  blob: Blob;
  name: string;
  warning: string;
}
export declare const OFFICE_NORMALIZED_EXTENSIONS: string[];
export declare function prepareOfficePreview(blob: Blob, filename: string): Promise<OfficePreviewSource>;

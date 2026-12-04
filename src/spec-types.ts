export const fieldTypes = ['text', 'number', 'select', 'boolean', 'date', 'other'] as const;
export type FieldType = (typeof fieldTypes)[number];
export type Field = { id: string; label: string; type: FieldType; required: boolean; rules: string };
export type Behavior = { id: string; title: string; given: string; when: string; then: string };
export type ReferenceImage = { path: string; alt: string };
export type Screen = {
  id: string; title: string; category: string; description: string;
  image: ReferenceImage | null; fields: Field[]; behaviors: Behavior[];
};
export type Specs = { version: 1; screens: Screen[] };
export type StoredSpecs = { data: Specs; revision: string };
export type BrowserSpecs = StoredSpecs & { token: string };

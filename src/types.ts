export type FieldType = 'text' | 'number' | 'select' | 'boolean' | 'date' | 'other';
export type SpecStatus = 'draft' | 'review' | 'confirmed';
export interface DecisionRecord { decidedAt: string; rationale: string; rejectedOptions: string[]; references: string[] }
export interface Field { id: string; label: string; type: FieldType; required: boolean; rules: string; decision: DecisionRecord | null }
export interface Behavior { id: string; title: string; given: string; when: string; then: string; decision: DecisionRecord | null }
export type QuestionTargetType = 'screen' | 'field' | 'behavior';
export interface OpenQuestion { id: string; targetType: QuestionTargetType; targetId: string; question: string; options: string[]; answer: string | null }
export interface ScreenImage { path: string; alt: string }
export interface Screen { id: string; title: string; category: string; description: string; status: SpecStatus; image: ScreenImage | null; fields: Field[]; behaviors: Behavior[]; questions: OpenQuestion[] }
export interface Specs { version: 1; screens: Screen[] }
export interface SpecsState { data: Specs; revision: string }
export interface ApiState extends SpecsState { token: string }
export function errorMessage(error: unknown): string { return error instanceof Error ? error.message : '処理に失敗しました。'; }
export function errorCode(error: unknown): string | undefined { return error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined; }

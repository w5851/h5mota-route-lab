export function variableData(text: string, prefix: string): unknown;
export function floorData(text: string): Map<string, unknown>;
export function readProjectFloor(dir: string, id: string): Promise<unknown>;
export function safeName(id: string): string;

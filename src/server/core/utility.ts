export function compact<T> (array: (T | undefined | null)[]): T[] {
    return array.filter(item => item) as T[];
}

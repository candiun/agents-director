export function samePath(first: string, second: string) {
  const normalize = (path: string) => {
    const value = path.replace(/\\/g, "/");
    return /^[a-z]:\//i.test(value) ? value.toLowerCase() : value;
  };
  return normalize(first) === normalize(second);
}

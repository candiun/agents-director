export type InsertionTarget = {
  element: HTMLElement;
  insert: () => void;
};

const targets = new WeakMap<Element, InsertionTarget>();

export function registerInsertionTarget(
  element: HTMLElement,
  insert: () => void,
) {
  targets.set(element, { element, insert });
}

export function insertionTargetAt(
  x: number,
  y: number,
): InsertionTarget | undefined {
  let element = document.elementFromPoint(x, y);

  while (element) {
    const target = targets.get(element);
    if (target) return target;
    element = element.parentElement;
  }

  return undefined;
}

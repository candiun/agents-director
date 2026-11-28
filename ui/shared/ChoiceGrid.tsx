import type { ComponentProps } from "react";

export function ChoiceGrid({
  className = "",
  ...props
}: ComponentProps<"div">) {
  return <div className={`choice-grid ${className}`} {...props} />;
}

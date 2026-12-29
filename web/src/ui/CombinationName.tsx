import { Fragment } from 'react';

export function CombinationName({ name, className = '' }: { name: string; className?: string }) {
  const parts = name.match(/[+-]?[^+-]+/g) ?? [name];
  return (
    <span className={`combo-name-text ${className}`.trim()} dir="ltr">
      {parts.map((part, index) => (
        <span key={`${part}-${index}`} className="combo-term">
          {part}
        </span>
      ))}
    </span>
  );
}

export function SourceList({ names }: { names: string[] }) {
  return (
    <>
      {names.map((name, index) => (
        <Fragment key={name}>
          {index > 0 ? '، ' : null}
          <CombinationName name={name} />
        </Fragment>
      ))}
    </>
  );
}

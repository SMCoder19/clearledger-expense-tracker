import { getCategoryIcon } from '../../lib/icons';

export function CategoryIcon({
  iconKey,
  colorHex,
  size = 'md',
}: {
  iconKey: string;
  colorHex: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const Icon = getCategoryIcon(iconKey);
  const dims =
    size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-11 w-11 rounded-2xl' : 'h-9 w-9 rounded-xl';
  const iconDims = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-5 w-5' : 'h-4 w-4';

  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center ${dims}`}
      style={{
        backgroundColor: `${colorHex}22`,
        color: colorHex,
        border: `1px solid ${colorHex}40`,
      }}
      aria-hidden="true"
    >
      <Icon className={iconDims} />
    </div>
  );
}

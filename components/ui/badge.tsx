import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
  {
    variants: {
      variant: {
        default: 'border-[#3D3D3D] bg-[#2D2D2D] text-gray-200',
        success: 'border-green-700/50 bg-green-700/20 text-green-200',
        warning: 'border-yellow-700/50 bg-yellow-700/20 text-yellow-200',
        info: 'border-blue-700/50 bg-blue-700/20 text-blue-200',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export function Badge({ className, variant, ...props }: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof badgeVariants>) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

import { Skeleton } from '@/shared/ui/skeleton';

export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-5 py-2 animate-in fade-in duration-200">
      <Skeleton className="h-24 w-full rounded-xl bg-[#101217] border border-white/[0.06]" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Skeleton className="h-32 rounded-xl bg-[#101217] border border-white/[0.06]" />
        <Skeleton className="h-32 rounded-xl bg-[#101217] border border-white/[0.06]" />
        <Skeleton className="h-32 rounded-xl bg-[#101217] border border-white/[0.06]" />
      </div>
      <Skeleton className="h-[420px] w-full rounded-xl bg-[#101217] border border-white/[0.06]" />
    </div>
  );
}

export default PageSkeleton;
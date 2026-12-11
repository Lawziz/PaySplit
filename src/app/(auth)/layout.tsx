import { BrandMark } from "@/components/brand-mark";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <main className="grid min-h-screen place-items-center bg-ink px-4 py-10">
    <div className="w-full max-w-md">
      <div className="mb-8 flex items-center justify-center gap-3"><BrandMark className="h-10 w-10" /><span className="text-2xl font-bold">PaySplit</span></div>
      {children}
    </div>
  </main>;
}
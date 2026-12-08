export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <main className="grid min-h-screen place-items-center bg-[#080D18] px-4 py-10">
    <div className="w-full max-w-md">
      <div className="mb-8 flex items-center justify-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-accent font-bold">P</span><span className="text-2xl font-bold">PaySplit</span></div>
      {children}
    </div>
  </main>;
}
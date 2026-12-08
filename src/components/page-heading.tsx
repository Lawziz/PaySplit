export function PageHeading({ title, description, action }: {
  title: string; description: string; action?: React.ReactNode;
}) {
  return <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
    <div><div className="eyebrow mb-2">PaySplit workspace</div><h1 className="text-2xl font-bold tracking-tight md:text-3xl">{title}</h1><p className="mt-2 text-sm text-muted">{description}</p></div>
    {action}
  </div>;
}
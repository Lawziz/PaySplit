import Image from "next/image";

export function BrandMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center overflow-hidden rounded-xl bg-accent ${className}`}>
      <Image
        src="/paysplit-logo.png"
        alt=""
        width={24}
        height={24}
        className="h-[68%] w-[68%] object-contain"
      />
    </span>
  );
}

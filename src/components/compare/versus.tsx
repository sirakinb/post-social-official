import type { ReactNode } from "react";
import { SchedulerLogo, type Scheduler } from "@/components/scheduler-logo";

export type Row = readonly [label: string, postSocial: ReactNode, other: ReactNode];

// One side-by-side table on a comparison page: Post Social's column, then the other
// scheduler's. The first column names what is compared.
export function Versus({ other, first, caption, rows }: { other: Scheduler; first: string; caption: string; rows: readonly Row[] }) {
  return (
    <div className="mt-5 overflow-x-auto">
      {/* On a phone all three columns fit the screen, so the other side is never off to the right. */}
      <table className="w-full table-fixed text-left text-[13px] leading-relaxed sm:min-w-[34rem] sm:table-auto sm:text-base">
        <caption className="pb-4 text-left text-[#FAF6F0]/75">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className="w-[26%] py-3 pr-3 sm:w-auto sm:pr-4">{first}</th>
            {(["Post Social", other] as const).map((name) => <th key={name} scope="col" className="py-3 pr-3 sm:pr-4"><SchedulerLogo name={name} className="mr-1.5 size-5 rounded-md align-middle sm:mr-2 sm:size-6" />{name}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, postSocial, theirs]) => (
            <tr key={label} className="border-t border-white/15 align-top">
              <th scope="row" className="py-4 pr-3">{label}</th>
              <td className="py-4 pr-3 sm:w-2/5 sm:pr-5">{postSocial}</td>
              <td className="py-4 sm:w-2/5">{theirs}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

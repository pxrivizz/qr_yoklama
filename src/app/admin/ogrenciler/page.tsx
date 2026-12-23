import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MaterialIcon } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { listStudentDirectory, type StudentAccountFilter } from "@/lib/admin/student-directory";
import { requireAdmin } from "@/lib/auth/authorization";
import { cn } from "@/lib/cn";
import { isYdoPhase, ydoPhaseLabel } from "@/lib/ydo/absence";

const FILTERS: { value: StudentAccountFilter; label: string }[] = [
  { value: "all", label: "Tümü" },
  { value: "with-account", label: "Hesabı olanlar" },
  { value: "without-account", label: "Hesabı olmayanlar" },
];

function pageHref(query: string, account: StudentAccountFilter, page = 1) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (account !== "all") params.set("hesap", account);
  if (page > 1) params.set("sayfa", String(page));
  const search = params.toString();
  return `/admin/ogrenciler${search ? `?${search}` : ""}`;
}

export default async function AdminStudentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  try {
    await requireAdmin();
  } catch {
    redirect("/giris");
  }

  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const account = FILTERS.find((filter) => filter.value === params.hesap)?.value ?? "all";
  const requestedPage = Number(params.sayfa);
  const { students, total, page, pageCount } = await listStudentDirectory({
    query,
    account,
    page: Number.isSafeInteger(requestedPage) ? requestedPage : 1,
  });

  return (
    <PageContainer width="wide" className="space-y-6">
      <div className="border-b border-line pb-6">
        <h1 className="font-h1 text-h1 text-on-surface">Öğrenciler</h1>
        <p className="mt-1 text-sm text-on-surface-variant">
          Ders listelerindeki bütün öğrenciler ve sisteme giriş yapmış öğrenci hesapları.
        </p>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <Form action="/admin/ogrenciler" className="flex w-full max-w-xl items-end gap-2" role="search">
          {account !== "all" && <input type="hidden" name="hesap" value={account} />}
          <div className="min-w-0 flex-1">
            <Input key={query} id="ogrenci-ara" name="q" type="search" label="Öğrenci ara" placeholder="Ad, öğrenci no veya e-posta" defaultValue={query} maxLength={100} />
          </div>
          <Button type="submit">Ara</Button>
        </Form>
        <nav aria-label="Hesap durumuna göre filtrele" className="flex flex-wrap gap-2">
          {FILTERS.map((filter) => (
            <Link
              key={filter.value}
              href={pageHref(query, filter.value)}
              aria-current={filter.value === account ? "true" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-[10px] border px-4 text-sm font-semibold transition-colors",
                filter.value === account
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-surface-container-lowest text-on-surface hover:bg-surface-container",
              )}
            >
              {filter.label}
            </Link>
          ))}
        </nav>
      </div>

      <section aria-labelledby="ogrenci-listesi" className="rounded-[20px] border border-line bg-surface-container-lowest">
        <h2 id="ogrenci-listesi" className="border-b border-line px-4 py-4 text-[17px] font-bold text-on-surface sm:px-5">
          {total.toLocaleString("tr-TR")} öğrenci
        </h2>
        {students.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-on-surface-variant">
            {query || account !== "all" ? "Aramanıza uyan öğrenci bulunamadı." : "Henüz öğrenci yok."}
          </p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {students.map((student) => (
              <li key={`${student.schoolNumber}:${student.userId}`}>
                <details className="group">
                  <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3.5 hover:bg-surface-container-low sm:px-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto_5rem_auto] [&::-webkit-details-marker]:hidden">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-on-surface">
                        {student.listName ?? student.accountName ?? "İsimsiz öğrenci"}
                      </p>
                      <p className="mt-0.5 text-xs tabular-nums text-on-surface-variant">
                        {student.schoolNumber ?? "Öğrenci no girilmemiş"}
                      </p>
                    </div>
                    <p className="order-3 min-w-0 truncate text-sm text-on-surface-variant max-md:col-span-2 md:order-none">
                      {student.email ?? "Hesap açmamış"}
                    </p>
                    <span className="order-4 md:order-none">
                      {!student.userId
                        ? <Badge>Hesap yok</Badge>
                        : student.hasUnmatchedCourse
                          ? <Badge variant="warning">Eşleşmeyen kayıt</Badge>
                          : <Badge variant="success">Hesap var</Badge>}
                    </span>
                    <span className="order-5 text-right text-sm tabular-nums text-on-surface-variant md:order-none">
                      {student.courses.length} ders
                    </span>
                    <MaterialIcon name="expand_more" className="order-2 text-xl text-on-surface-variant transition-transform group-open:rotate-180 md:order-none" />
                  </summary>
                  <div className="px-4 pb-4 sm:px-5">
                    <div className="rounded-xl bg-surface-container-low px-4 py-1">
                      {student.userId && student.listName && student.accountName && (
                        <p className="border-b border-line py-3 text-sm text-on-surface-variant">
                          Hesaptaki ad: <span className="font-semibold text-on-surface">{student.accountName}</span>
                        </p>
                      )}
                      {student.courses.length === 0 ? (
                        <p className="py-3 text-sm text-on-surface-variant">Kayıtlı olduğu aktif ders yok.</p>
                      ) : (
                        <ul className="divide-y divide-line">
                          {student.courses.map(({ id, course, isMandatory, matchedUserId }) => (
                            <li key={id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                              <div className="min-w-0 [overflow-wrap:anywhere]">
                                <p className="text-sm font-semibold text-on-surface">{course.code} · {course.name}</p>
                                <p className="mt-0.5 text-xs text-on-surface-variant">
                                  {[
                                    course.branchCode && `Şube ${course.branchCode}`,
                                    isYdoPhase(course.ydoPhase) && ydoPhaseLabel(course.ydoPhase),
                                    course.teacher.name ?? course.teacher.email,
                                  ].filter(Boolean).join(" · ")}
                                </p>
                              </div>
                              <p className="text-xs font-medium text-on-surface-variant">
                                {isMandatory ? "Devam zorunlu" : "Devamdan muaf"}
                                {student.userId && matchedUserId !== student.userId ? " · Hesapla eşleşmedi" : ""}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
        {pageCount > 1 && (
          <nav aria-label="Sayfalar" className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm sm:px-5">
            {page > 1
              ? <Link href={pageHref(query, account, page - 1)} className="inline-flex min-h-11 items-center font-semibold text-on-surface hover:underline">Önceki</Link>
              : <span />}
            <span className="tabular-nums text-on-surface-variant">Sayfa {page} / {pageCount}</span>
            {page < pageCount
              ? <Link href={pageHref(query, account, page + 1)} className="inline-flex min-h-11 items-center font-semibold text-on-surface hover:underline">Sonraki</Link>
              : <span />}
          </nav>
        )}
      </section>
    </PageContainer>
  );
}

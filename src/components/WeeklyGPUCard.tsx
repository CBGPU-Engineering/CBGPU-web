'use client';

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { useAlert } from '@/lib/alert';
import { useAuth } from '@/lib/useAuth';
import {useSchoolResourcePermission} from '@/components/schools/SchoolResourceScope';
import { Badge } from '@/components/ui/badge';
import { SuccessFeedback } from '@/components/ui/product-motion';
import { startOfWeek, endOfWeek, addWeeks, format, parseISO } from 'date-fns';
import { ko } from 'date-fns/locale';
import { CalendarDays, Lock, CheckCircle2, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { remoteGpuModel } from '@/lib/gpuCatalog';

export default function WeeklyGPUCard({ id }: { id: number }) {
  const model = remoteGpuModel(id);
  const { showError } = useAlert();
  const { isApproved } = useAuth();
  const gpuPermission=useSchoolResourcePermission('gpu',isApproved);
  const requestInProgress=useRef(false);
  const [selectedWeeks, setSelectedWeeks] = useState<Date[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [completedRequest, setCompletedRequest] = useState('');
  const [approvedReservations, setApprovedReservations] = useState<any[]>([]);
  const [showSchedule, setShowSchedule] = useState(false);

  useEffect(() => {
    fetchApprovedReservations();
  }, [id]);

  const fetchApprovedReservations = async () => {
    const now = new Date();
    const { data } = await supabase.rpc('get_gpu_booking_schedule', {
      p_from: now.toISOString(), p_to: new Date(now.getTime() + 90 * 86400000).toISOString(), p_gpu_id: id,
    });
    if (data) setApprovedReservations(data);
  };

  const weeks = Array.from({ length: 8 }, (_, i) => {
    const mon = startOfWeek(addWeeks(new Date(), i), { weekStartsOn: 1 });
    const sun = endOfWeek(addWeeks(new Date(), i), { weekStartsOn: 1 });
    return { mon, sun };
  });

  /** 그 주에 걸친 승인된 예약이 있으면(조기 종료로 일부만 썼어도) 실제 남은 기간만 계산한다.
   * 겹치는 예약들의 종료 시각 중 가장 늦은 것 이후부터를 신청 가능 구간으로 본다 — 조기
   * 종료로 비게 된 뒷부분을 다른 사람이 신청할 수 있게 하기 위함. */
  const getWeekAvailability = (mon: Date, sun: Date) => {
    const overlapping = approvedReservations.filter(res => {
      const s = parseISO(res.start_time);
      const e = parseISO(res.end_time);
      return s < sun && e > mon;
    });
    if (overlapping.length === 0) return { taken: false, availableFrom: mon };

    const latestEnd = overlapping.reduce((max, res) => {
      const e = parseISO(res.end_time);
      return e > max ? e : max;
    }, mon);

    const availableFrom = latestEnd > mon ? latestEnd : mon;
    return { taken: availableFrom >= sun, availableFrom };
  };

  const isWeekTaken = (mon: Date, sun: Date) => getWeekAvailability(mon, sun).taken;

  const toggleWeek = (mon: Date) => {
    setSelectedWeeks(prev => {
      const exists = prev.some(d => d.getTime() === mon.getTime());
      return exists ? prev.filter(d => d.getTime() !== mon.getTime()) : [...prev, mon];
    });
  };

  const handleSubmit = async () => {
    if(requestInProgress.current)return;
    requestInProgress.current=true;setIsSubmitting(true);
    try{await submitRequest()}finally{requestInProgress.current=false;setIsSubmitting(false)}
  };
  const submitRequest = async () => {
    setCompletedRequest('');
    if (!await gpuPermission.verify()) {
      showError(gpuPermission.enabled?gpuPermission.reason:'이름과 학번을 확인해야 예약할 수 있어요. 프로필에서 정보를 확인해 주세요.'); return;
    }
    if (selectedWeeks.length === 0) { showError('주차를 선택해 주세요.'); return; }

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { showError('로그인한 뒤 다시 신청해 주세요.'); return; }

    setIsSubmitting(true);
    try {
      const { data: existing, error: checkError } = await supabase.rpc('get_gpu_booking_schedule', {
        p_from: new Date().toISOString(),
        p_to: endOfWeek(addWeeks(new Date(), 7), { weekStartsOn: 1 }).toISOString(),
        p_gpu_id: id,
      });

      if (checkError) throw checkError;

      // 선택된 주를 날짜 순으로 정렬
      const sorted = [...selectedWeeks].sort((a, b) => a.getTime() - b.getTime());

      // 연속된 주끼리 하나의 그룹으로 병합
      const groups: { start: Date; end: Date }[] = [];
      let groupStart = startOfWeek(sorted[0], { weekStartsOn: 1 });
      groupStart.setHours(0, 0, 0, 0);
      let groupEnd = endOfWeek(sorted[0], { weekStartsOn: 1 });
      groupEnd.setHours(23, 59, 59, 999);

      for (let i = 1; i < sorted.length; i++) {
        const prevMon = startOfWeek(sorted[i - 1], { weekStartsOn: 1 });
        const curMon = startOfWeek(sorted[i], { weekStartsOn: 1 });
        const daysDiff = Math.round((curMon.getTime() - prevMon.getTime()) / (1000 * 60 * 60 * 24));

        if (daysDiff === 7) {
          // 연속 — 현재 그룹 끝을 연장
          groupEnd = endOfWeek(sorted[i], { weekStartsOn: 1 });
          groupEnd.setHours(23, 59, 59, 999);
        } else {
          // 비연속 — 현재 그룹 저장 후 새 그룹 시작
          groups.push({ start: new Date(groupStart), end: new Date(groupEnd) });
          groupStart = startOfWeek(sorted[i], { weekStartsOn: 1 });
          groupStart.setHours(0, 0, 0, 0);
          groupEnd = endOfWeek(sorted[i], { weekStartsOn: 1 });
          groupEnd.setHours(23, 59, 59, 999);
        }
      }
      groups.push({ start: new Date(groupStart), end: new Date(groupEnd) });

      // 충돌 체크 및 레코드 생성
      const records = [];
      for (const { start, end } of groups) {
        // 이 구간 맨 앞에 이미 승인된 예약이 걸쳐 있으면(조기 종료로 일부만 쓰고 끝난 경우 등)
        // 전체 기간을 막지 않고, 그 예약이 끝난 시점 이후 남은 기간만 신청 구간으로 좁힌다.
        let adjustedStart = new Date(Math.max(start.getTime(), Date.now() + 2 * 60000));
        const overlappingAtStart = existing?.filter((res: { start_time: string; end_time: string }) => {
          const s = new Date(res.start_time);
          const e = new Date(res.end_time);
          return s <= adjustedStart && e > adjustedStart;
        });
        if (overlappingAtStart && overlappingAtStart.length > 0) {
          const latestEnd = overlappingAtStart.reduce((max: Date, r: { end_time: string }) => {
            const e = new Date(r.end_time);
            return e > max ? e : max;
          }, adjustedStart);
          if (latestEnd > adjustedStart) adjustedStart = latestEnd;
        }

        if (adjustedStart >= end) {
          setIsSubmitting(false);
          showError(`${format(start, 'M월 d일', { locale: ko })} 주는 예약할 수 있는 시간이 남아 있지 않아요. 다른 주를 선택해 주세요.`); return;
        }

        const hasConflict = existing?.some((res: { start_time: string; end_time: string }) => {
          const s = new Date(res.start_time);
          const e = new Date(res.end_time);
          return adjustedStart < e && end > s;
        });

        if (hasConflict) {
          setIsSubmitting(false);
          showError(`${format(start, 'M월 d일', { locale: ko })} 주에는 대기 중이거나 승인된 예약이 있어요. 다른 주를 선택해 주세요.`); return;
        }

        records.push({
          gpu_id: id,
          user_id: user.id,
          user_email: user.email,
          start_time: adjustedStart.toISOString(),
          end_time: end.toISOString(),
          status: 'pending',
        });
      }

      const { error } = await supabase.from('reservations').insert(records);
      if (error) throw error;
      const totalWeeks = selectedWeeks.length;
      setCompletedRequest(`${totalWeeks}주, ${records.length}건의 신청을 보냈어요. 내 예약에서 처리 상태를 확인해 주세요.`);
      setSelectedWeeks([]);
      fetchApprovedReservations();
    } catch (err: any) {
      showError(err?.code === '23P01' ? '선택한 시간에 대기 중이거나 승인된 GPU 예약이 있어요. 다른 시간을 선택해 주세요.' : '예약 신청 결과를 확인하지 못했어요. 내 예약에서 상태를 확인한 뒤 다시 신청해 주세요.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card className="overflow-hidden border-border bg-card group shadow-sm flex flex-col h-full rounded-2xl">
      <CardHeader className="p-0 overflow-hidden relative">
        <div className="relative w-full h-32">
          <Image
            src={model.image}
            alt={`NVIDIA ${model.name}`}
            fill
            sizes="(max-width: 768px) 100vw, 400px"
            className={model.image.endsWith('.png') ? 'object-contain p-2' : 'object-cover'}
          />
        </div>
        <div className="absolute top-2 right-2">
          <Button
            variant="secondary"
            size="xs"
            className="text-xs font-semibold h-6 bg-background/80 backdrop-blur-sm shadow-sm"
            aria-expanded={showSchedule} aria-label={showSchedule?`GPU ${id} 예약 입력으로 돌아가기`:`GPU ${id} 예약 일정 보기`} onClick={() => setShowSchedule(!showSchedule)}
          >
            {showSchedule ? '예약 현황 닫기' : '예약 현황 보기'}
          </Button>
        </div>
        <div className="absolute top-2 left-2">
          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-violet-500/80 text-white backdrop-blur-sm">
            주 단위
          </span>
        </div>
      </CardHeader>

      <CardContent className="p-4 space-y-4 flex-grow">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xl font-bold">GPU #{id}</h3>
            <p className="text-xs text-muted-foreground font-semibold">{model.name}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Badge variant="muted">주 단위 예약</Badge>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-violet-500/10 text-violet-600 border border-violet-500/20">주 단위 예약</span>
          </div>
        </div>

        {showSchedule ? (
          <div className="space-y-2 animate-in fade-in slide-in-from-top-1 duration-300">
            <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
              <CalendarDays className="size-3" /> 신청된 예약
            </p>
            <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
              {approvedReservations.length === 0 ? (
                <p className="text-xs text-muted-foreground/50 pl-1">승인된 예약이 없어요</p>
              ) : (
                approvedReservations.map((res, i) => (
                  <div key={i} className="text-xs p-2.5 bg-muted/30 rounded-2xl border border-border/30">
                    <div className="flex justify-between font-bold">
                      <span>
                        {format(parseISO(res.start_time), 'M/d (eee)', { locale: ko })}
                        <span className="mx-1 opacity-40">–</span>
                        {format(parseISO(res.end_time), 'M/d (eee)', { locale: ko })}
                      </span>
                      <span className="text-emerald-600">예약됨</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2 animate-in fade-in duration-300">
            <p className="text-xs font-semibold text-muted-foreground">예약할 주차 선택</p>
            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
              {weeks.map(({ mon, sun }, i) => {
                const { taken, availableFrom } = getWeekAvailability(mon, sun);
                const partial = !taken && availableFrom.getTime() > mon.getTime();
                const isSelected = selectedWeeks.some(d => d.getTime() === mon.getTime());

                return (
                  <button
                    key={i}
                    type="button" aria-pressed={isSelected}
                    disabled={taken}
                    onClick={() => !taken && toggleWeek(mon)}
                    className={cn(
                      'w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-left transition-all duration-200',
                      taken
                        ? 'opacity-40 cursor-not-allowed bg-muted/20 border-border/30'
                        : isSelected
                        ? 'border-primary bg-primary/10 shadow-sm'
                        : 'border-border/50 hover:border-primary/50 hover:bg-muted/30 active:scale-[0.98]'
                    )}
                  >
                    <div>
                      <p className="text-xs font-semibold">
                        {format(mon, 'M월 d일', { locale: ko })}
                        <span className="mx-1 opacity-40">–</span>
                        {format(sun, 'M월 d일 (eee)', { locale: ko })}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {i === 0 ? '이번 주' : `${i}주 후`}
                      </p>
                      {partial && (
                        <p className="text-xs text-amber-600 font-bold mt-0.5">
                          {format(availableFrom, 'M/d HH:mm', { locale: ko })}부터 신청 가능(조기 종료로 일부 남음)
                        </p>
                      )}
                    </div>
                    {taken ? (
                      <Lock className="size-3.5 text-muted-foreground shrink-0" />
                    ) : isSelected ? (
                      <CheckCircle2 className="size-3.5 text-primary shrink-0" />
                    ) : (
                      <ChevronRight className="size-3.5 text-muted-foreground/40 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>

      {completedRequest&&<div className="px-4 pb-4"><SuccessFeedback compact title="예약 신청을 보냈어요" description={completedRequest}><a href="#my-gpu-reservations" className="text-sm font-semibold text-primary">내 예약에서 처리 상태 확인하기</a></SuccessFeedback></div>}
      <CardFooter className="p-4 pt-0">
        <Button
          onClick={handleSubmit}
          disabled={isSubmitting || !gpuPermission.allowed || selectedWeeks.length === 0 || showSchedule}
          className="w-full font-bold py-5 transition-all active:scale-95 text-xs"
        >
          {isSubmitting
            ? '신청 중...'
            : selectedWeeks.length > 0
            ? `${selectedWeeks.length}주 예약 신청하기`
            : '주차를 선택하세요'}
        </Button>
      </CardFooter>
    </Card>
  );
}

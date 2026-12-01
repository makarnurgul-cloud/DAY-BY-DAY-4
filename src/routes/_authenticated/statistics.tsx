import { createFileRoute } from '@tanstack/react-router';
import { Workspace } from '@/components/day/workspace';
import { dayQuery } from '@/lib/day.queries';
import { pageHead } from '@/lib/day';
export const Route=createFileRoute('/_authenticated/statistics')({
 validateSearch:(search:Record<string,unknown>)=>({metric:search.metric==='goals'||search.metric==='diary'||search.metric==='mood'||search.metric==='habits'?search.metric:'habits'}),
 head:()=>pageHead('Статистика','day by day ♡ — статистика үшін жеке кеңістік.'),
 loader:({context})=>context.queryClient.ensureQueryData(dayQuery),
 component:()=> <Workspace section="/statistics" initialMetric={Route.useSearch().metric}/>,
});

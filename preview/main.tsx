import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { WarRoom } from '@/Pages/WarRoom/_components/WarRoom';
import '../syrianzone/resources/css/app.css';

// The artifact viewer runs the page in a sandboxed frame, where replaceState may be refused. The board's
// address sync is a convenience, so a refusal is swallowed rather than allowed to stop playback.
const replace = window.history.replaceState.bind(window.history);
window.history.replaceState = (...args: Parameters<History['replaceState']>) => {
    try {
        replace(...args);
    } catch {
        /* sandboxed: keep the board working without the address */
    }
};

function Preview() {
    return (
        <>
            <p className="bg-sz-node px-4 py-2 text-center text-sm font-semibold text-sz-node-foreground">معاينة خاصة — ليست منشورة على المساحة السورية</p>
            <header className="mx-auto w-full max-w-[76rem] px-3 pt-10 pb-6 md:px-6">
                <h1 className="font-display text-4xl leading-tight font-bold text-balance md:text-5xl">غرفة عمليات ردع العدوان</h1>
                <p className="mt-3 max-w-[62ch] text-base text-muted-foreground md:text-lg">
                    خريطة تعيد أيام المعركة الاثني عشر، من ريف حلب الغربي في 27 تشرين الثاني إلى دمشق في 8 كانون الأول 2024.
                </p>
            </header>
            <main className="flex flex-col gap-8 px-3 pb-14 md:px-6">
                <WarRoom />
            </main>
        </>
    );
}

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <Preview />
    </StrictMode>,
);

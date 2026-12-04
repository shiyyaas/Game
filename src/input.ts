import {bindings, type InputEvent} from './combat'

export function keyboard(emit:(event:InputEvent)=>void, pause:()=>void, clear:()=>void) {
  const handle = (event:KeyboardEvent, pressed:boolean) => {
    const interactive = event.target instanceof HTMLElement &&
      Boolean(event.target.closest('input, select, textarea, dialog') ||
        (event.code === 'Space' && event.target.closest('button, summary')))
    if (pressed && event.code === 'Escape') { pause(); return }
    if ((interactive && pressed) || !bindings[event.code]) return
    event.preventDefault()
    if (!event.repeat) emit({action:bindings[event.code],at:performance.now(),pressed})
  }
  window.addEventListener('keydown',event=>handle(event,true))
  window.addEventListener('keyup',event=>handle(event,false))
  window.addEventListener('blur',clear)
}

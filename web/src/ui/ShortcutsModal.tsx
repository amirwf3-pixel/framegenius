import { useEffect } from 'react';
import { IconClose, IconKeyboard } from './Icons';

interface ShortcutsModalProps {
  onClose: () => void;
}

const GROUPS: Array<{ title: string; items: Array<{ keys: string[]; label: string }> }> = [
  {
    title: 'جریان کار',
    items: [
      { keys: ['1'], label: 'تب مدل' },
      { keys: ['2'], label: 'تب بارها' },
      { keys: ['3'], label: 'تب نتایج' },
      { keys: ['?'], label: 'نمایش این راهنما' },
    ],
  },
  {
    title: 'ابزارهای صفحه',
    items: [
      { keys: ['V'], label: 'ابزار انتخاب و جابه‌جایی گره' },
      { keys: ['N'], label: 'ابزار افزودن گره' },
      { keys: ['E'], label: 'ابزار ترسیم عضو' },
      { keys: ['Esc'], label: 'لغو ابزار یا انتخاب' },
      { keys: ['Alt', 'Drag'], label: 'جابه‌جایی صفحه' },
      { keys: ['Wheel'], label: 'بزرگ‌نمایی' },
    ],
  },
  {
    title: 'ویرایش',
    items: [
      { keys: ['Ctrl', 'Z'], label: 'واگرد' },
      { keys: ['Ctrl', 'Shift', 'Z'], label: 'از نو' },
      { keys: ['Ctrl', 'Y'], label: 'از نو' },
      { keys: ['Ctrl', 'D'], label: 'تکرار گره یا عضو انتخاب‌شده' },
      { keys: ['Delete'], label: 'حذف گره یا عضو انتخاب‌شده' },
      { keys: ['Ctrl', 'S'], label: 'ذخیرهٔ مدل به‌صورت JSON' },
    ],
  },
];

export function ShortcutsModal({ onClose }: ShortcutsModalProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="کلیدهای میان‌بر" onClick={onClose}>
      <div className="modal-card" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-title">
            <IconKeyboard size={18} />
            <span>کلیدهای میان‌بر</span>
          </div>
          <button type="button" className="icon-btn" aria-label="بستن" title="بستن (Esc)" onClick={onClose}>
            <IconClose size={17} />
          </button>
        </div>
        <div className="modal-body">
          {GROUPS.map((group) => (
            <section key={group.title} className="shortcut-group">
              <h3>{group.title}</h3>
              <ul>
                {group.items.map((item) => (
                  <li key={item.keys.join('+')}>
                    <span>{item.label}</span>
                    <span className="keys">
                      {item.keys.map((key) => (
                        <kbd key={key} dir="ltr">
                          {key}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

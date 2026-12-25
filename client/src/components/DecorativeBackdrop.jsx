import leftBill from '../assets/left-split-bill.png';
import rightBill from '../assets/right-split-bill.png';
import notesImg from '../assets/notes.png';

export function DecorativeBackdrop() {
  return (
    <div className="bg-decor" aria-hidden="true">
      <img src={leftBill} alt="" className="bg-decor-item bg-decor-left" />
      <img src={rightBill} alt="" className="bg-decor-item bg-decor-right" />
      <img src={notesImg} alt="" className="bg-decor-item bg-decor-notes" />
    </div>
  );
}

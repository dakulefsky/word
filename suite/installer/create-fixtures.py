"""Create tiny valid Unicode-path fixtures using only the Python standard library."""
import pathlib,sys,wave
root=pathlib.Path(sys.argv[1]);root.mkdir(parents=True,exist_ok=True)
(root/'כתב & notes.txt').write_text('SUITE_HANDOFF_שלום\n',encoding='utf-8')
objects=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 240 320] /Resources << >> /Contents 4 0 R >>',b'<< /Length 0 >>\nstream\n\nendstream']
data=bytearray(b'%PDF-1.4\n');offsets=[0]
for i,obj in enumerate(objects,1):offsets.append(len(data));data.extend(f'{i} 0 obj\n'.encode()+obj+b'\nendobj\n')
xref=len(data);data.extend(b'xref\n0 5\n0000000000 65535 f \n')
for offset in offsets[1:]:data.extend(f'{offset:010d} 00000 n \n'.encode())
data.extend(f'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode());(root/'ספר & notes.pdf').write_bytes(data)
with wave.open(str(root/'שיעור.wav'),'wb') as f:f.setnchannels(1);f.setsampwidth(2);f.setframerate(16000);f.writeframes(b'\0\0'*16000)

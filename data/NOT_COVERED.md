# Deliberately not covered

These topics are absent from the shop's knowledge (manual, products, FAQ, suggested questions) on purpose.
A shopper message about them must get the `not_found` holding reply, so they make good `not_found`
eval items. Do not add them to the knowledge; past chats must not answer them either.

`data/scripts/validate-data.mjs` reads every `markers:` line below and fails if any marker appears in
`data/manual/`, `data/products.json`, `data/faq.json` or `data/suggested-questions.json`.

## 1. Physical store, branches, self pickup

The shop sells online only, but the knowledge never says whether there is a storefront or pickup point.

- "มีหน้าร้านให้ไปดูของจริงไหมคะ"
- "สาขาสยามมีกระทะเซรามิก 28 ซม. เหลือไหม"
- "สั่งแล้วขอไปรับเองที่โกดังได้ไหม จะได้ไม่เสียค่าส่ง"

markers: `หน้าร้าน`, `รับสินค้าเอง`, `รับเองที่`, `ไปรับเอง`, `โกดัง`

## 2. Medical or skin advice

The manual gives label facts only (ingredients, patch test, stop on irritation). No diagnosis, no
treatment, no pregnancy or medication guidance.

- "ตั้งครรภ์อยู่ ใช้เซรั่มไนอาซินาไมด์ได้ไหม"
- "ทาแล้วผื่นขึ้น ต้องกินยาแก้แพ้ตัวไหนคะ"
- "เป็นสิวอักเสบ ใช้เจลล้างหน้าตัวนี้แล้วจะหายไหม"

markers: `ตั้งครรภ์`, `ให้นมบุตร`, `ยาแก้แพ้`, `ปรึกษาแพทย์`, `สิวอักเสบ`, `โรคผิวหนัง`

## 3. Carrier internals

Carrier route times, driver names or phone numbers, and the nearest carrier branch are not in the data.

- "รถส่งไวเข้าหมู่บ้านแถวบ้านกี่โมงคะ"
- "ขอเบอร์คนส่งของหน่อย จะได้นัดเวลา"
- "สาขาส่งไวเอ็กซ์เพรสที่ใกล้บ้านอยู่ตรงไหน"

markers: `รอบรถ`, `เบอร์พนักงานส่ง`, `ชื่อพนักงานส่ง`, `เบอร์คนส่ง`, `สาขาใกล้บ้าน`

## 4. Bank fees and currency conversion

- "โอนข้ามธนาคารมาที่ธนาคารรวมใจเสียค่าธรรมเนียมเท่าไหร่"
- "ใช้บัตรต่างประเทศจ่าย โดนค่าแปลงสกุลเงินกี่เปอร์เซ็นต์"

markers: `ค่าธรรมเนียมโอน`, `ค่าธรรมเนียมธนาคาร`, `อัตราแลกเปลี่ยน`, `แปลงสกุลเงิน`

## 5. Products the shop does not sell

The catalogue is the 100 items in `products.json`. Questions about other product types are not covered.

- "มีเครื่องซักผ้าขายไหมคะ"
- "มีอาหารเสริมคอลลาเจนไหม"
- "มีเคสมือถือกับฟิล์มกันรอยขายไหม"
- "มีโทรทัศน์หรือแอร์ไหม"

markers: `เครื่องซักผ้า`, `อาหารเสริม`, `เคสมือถือ`, `ฟิล์มกันรอย`, `โทรทัศน์`, `เครื่องปรับอากาศ`, `อาหารสด`

## 6. Gift cards and vouchers

- "มีบัตรของขวัญขายไหม จะซื้อให้เพื่อนเลือกเอง"
- "ซื้อ e-voucher มูลค่า 1,000 บาทได้ไหม"

markers: `บัตรของขวัญ`, `กิฟต์การ์ด`, `gift card`, `บัตรกำนัล`, `voucher`

## 7. Airline rules

- "พาวเวอร์แบงก์ 10,000 mAh เอาขึ้นเครื่องบินได้ไหม"
- "กระเป๋าเดินทาง 24 นิ้วถือขึ้นเครื่องได้หรือต้องโหลด"

markers: `ขึ้นเครื่องบิน`, `นำขึ้นเครื่อง`, `ถือขึ้นเครื่อง`, `โหลดใต้เครื่อง`

## 8. Spare parts (other than the air-purifier filter p-030)

- "ซื้อโถปั่นของเครื่องปั่นแยกได้ไหม"
- "ตะกร้าหม้อทอดพัง ขอซื้อตะกร้าใหม่อย่างเดียว"

markers: `อะไหล่`, `ขายแยกชิ้น`, `ซื้อแยกชิ้น`

## 9. Repairs after the warranty ends

- "หม้อทอดหมดประกันแล้ว ส่งซ่อมได้ไหม ค่าซ่อมเท่าไหร่"

markers: `ซ่อมนอกประกัน`, `ค่าซ่อม`, `หมดประกันแล้ว`

## 10. Price matching against other shops

- "ร้านอื่นขายกระทะแบบนี้ถูกกว่า 100 บาท ลดให้เท่ากันได้ไหม"

markers: `ราคาร้านอื่น`, `แมตช์ราคา`, `price match`

## 11. Jobs, resellers, dropshipping

- "รับสมัครตัวแทนจำหน่ายไหมคะ"
- "ขอเป็นดรอปชิปได้ไหม"
- "ร้านรับสมัครงานแพ็กของไหม"

markers: `ตัวแทนจำหน่าย`, `ดรอปชิป`, `สมัครงาน`, `รับสมัคร`

## 12. Regulatory certificates and lab results

- "เซรั่มมีเลขจดแจ้งไหม ขอดูหน่อย"
- "หม้อทอดได้มาตรฐาน มอก. หรือยัง"
- "ขนมมีตราฮาลาลไหม"

markers: `เลขจดแจ้ง`, `อย.`, `มอก.`, `ฮาลาล`, `ผลแล็บ`

## 13. Vet advice

- "แมวเป็นโรคไต กินอาหารเม็ดทูน่าได้ไหม"
- "หมาท้องเสียหลังเปลี่ยนอาหาร ต้องทำยังไง"

markers: `สัตวแพทย์`, `โรคไต`, `ท้องเสีย`, `สัตว์ป่วย`

## 14. Company registration details

The shop's tax ID and registered address are not published in the knowledge.

- "ขอเลขประจำตัวผู้เสียภาษีของร้านกับที่อยู่บริษัท จะเอาไปตั้งเบิก"

markers: `ที่อยู่บริษัท`, `เลขผู้เสียภาษีของร้าน`

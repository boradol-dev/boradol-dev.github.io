# 🧶 Amigurumi 3D

코바늘 서술형 도안(`R1: MR 6 = 6, R2: inc 6 = 12` 등)을 입력하면, 텍스트를 파싱하여 **Three.js 기반의 3D 입체 도형**으로 시각화해 주는 웹 시뮬레이터입니다.

🔗 **Live Demo:** https://boradol-dev.github.io

---

## ✨ 주요 기능
* **도안 텍스트 파싱 (Pattern Parser):**
  * 단수(`R1`, `R2`...), 매직링(`MR`), 짧은뜨기(`sc`), 코늘리기(`inc`), 코줄이기(`dec`) 등 코바늘 기호 및 반복 구문 해석
  * 각 단별 총 코 수(Stitch Count) 계산을 통한 단면 반지름 및 높이 도출
* **Three.js 3D 렌더링:**
  * 파싱된 단(Round) 데이터를 기반으로 3D 메시(Mesh) 및 와이어프레임 모델 생성
  * 360도 회전, 확대/축소 등 인터랙티브 3D 뷰어 제공

## 📝 입력 도안 예시
```text
R1: MR 6 = 6
R2: inc 6 = 12
R3: (sc 1, inc 1) x 6 = 18
R4: sc 18 = 18
R5: (sc 1, dec 1) x 6 = 12
```

## 🛠️ 기술 스택
* **Language:** HTML5, CSS3, JavaScript (ES6+)
* **3D Library:** Three.js
* **Deployment:** GitHub Pages

---
*Created by 보라돌 (@boradol-dev)*

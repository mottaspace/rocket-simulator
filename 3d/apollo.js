// 아폴로 11호의 실제 교신 (1969년 7월, NASA 공개 녹음 "Apollo 11 Highlights"와 NASA Historical Sounds에서 잘라 냄)
// lines: [시작(초), 말하는 사람, 한국어, 영어 원문] · now: 앞의 교신을 끊고 바로 · wait: 이만큼(초) 안에 차례가 안 오면 건너뜀
const H = '휴스턴 관제센터', A = '닐 암스트롱', B = '버즈 올드린', M = '마이클 콜린스', P = 'NASA 중계 해설';
export const CLIPS = {
  liftoff: { dur: 12.0, lines: [[0, P, '이륙! 이륙했습니다. 아폴로 11호가 날아오릅니다!', 'Liftoff! We have a liftoff. Liftoff on Apollo 11.'], [9.6, P, '발사탑을 지났습니다.', 'Tower cleared.']] },
  tli: { dur: 9.3, wait: 60, lines: [[0, H, '아폴로 11호, 여기는 휴스턴. 달로 떠나도 좋다.', 'Apollo 11, this is Houston. You are Go for TLI.'], [6.2, '아폴로 11호', '고맙다.', 'Thank you.']] },
  ride: { dur: 9.8, wait: 60, lines: [[0, A, '새턴 로켓이 우리를 멋지게 태워다 줬다.', 'That Saturn gave us a magnificent ride.'], [4.2, H, '그렇게 전하겠다. 이제 정말 달로 가고 있는 것 같다.', "We'll pass that on. It looks like you're well on your way now."]] },
  earth: { dur: 35.2, top: 1, wait: 60, lines: [[0, A, '왼쪽 창으로 지구가 보인다. 반보다 조금 더 둥근 모습이다.', "It's a little more than a half Earth."], [8.5, A, '동태평양이 보이고, 위쪽 절반에는 북아메리카와 알래스카가 보인다.', "We're looking at the eastern Pacific Ocean…"], [20.5, A, '바다는 뚜렷한 푸른빛이고, 지구를 가로지르는 커다란 흰 구름 띠가 보인다.', 'You can see the oceans with a definite blue cast…']] },
  loi: { dur: 31.3, wait: 60, lines: [[0, H, '11호, 여기는 휴스턴. 달 궤도에 들어가도 좋다.', 'You are Go for LOI.'], [6.5, '아폴로 11호', '알았다. 달 궤도 진입.', 'Okay. Go for LOI.'], [12.5, H, '모든 장치가 좋다. 이제 모퉁이를 돌아간다. 달 뒤편을 지나서 만나자.', "We'll see you on the other side."], [26.5, '아폴로 11호', '여기도 모두 괜찮아 보인다.', 'Everything looks okay up here.']] },
  perfect: { dur: 12.9, wait: 40, lines: [[0, H, '엔진 점화 결과를 다시 한번 불러 주겠나?', 'Could you repeat your burn status report?'], [8.4, '아폴로 11호', '그건… 그야말로 완벽했다!', 'It was like perfect!']] },
  wings: { dur: 3.0, lines: [[0, H, '이글, 어떤가?', 'How does it look?'], [1.1, A, '이글호에 날개가 생겼다!', 'The Eagle has wings!']] },
  swim: { dur: 14.6, lines: [[0, M, '휴스턴, 여기는 컬럼비아호.', 'Houston, Columbia.'], [5.2, H, '마이크, 어떻게 됐나?', 'How did it go?'], [7.6, M, '모든 게 술술 풀리고 있다. 아름답다!', "Everything's going just swimmingly. Beautiful!"]] },
  pdi: { dur: 8.6, lines: [[0, H, '이글, 여기는 휴스턴. 동력 하강을 시작해도 좋다.', 'Eagle, Houston. You are Go for PDI.'], [6.2, '이글호', '알았다.', 'Roger. Understand.']] },
  alarm: { dur: 21.5, now: 1, lines: [[0, P, '계속 진행합니다. 고도 8,200 m.', "We're still Go. Altitude 27,000 feet."], [3.3, B, '같은 경보다. 16-68을 띄우면 나오는 것 같다.', 'Same alarm, and it appears to come up when we have a 16/68 up.'], [7.2, H, '알았다.', 'Roger. Copy.'], [12.6, H, '이글, 그 값은 우리가 대신 지켜보겠다.', "We'll monitor your Delta-H."], [18.3, H, '지금 좋아 보인다.', "It's looking good to us."]] },
  go: { dur: 22.9, now: 1, lines: [[0, H, '알았다. 1201 경보. 계속하라! 같은 종류다. 계속하라!', "1201 alarm. We're Go. Same type. We're Go."], [7.0, B, '600 m. 600 m.', '2000 feet. 2000 feet.'], [11.5, B, '47도.', '47 degrees.'], [17.5, H, '이글, 아주 좋다. 계속하라!', "Eagle, looking great. You're Go."]] },
  final: { dur: 41.6, now: 1, lines: [[0, B, '23 m. 좋아 보인다. 앞으로 조금씩.', "75 feet. And it's looking good."], [8.5, H, '연료 60초 남았다.', '60 seconds.'], [13.5, B, '18 m. 천천히 내려간다. 앞으로, 앞으로. 좋다.', '60 feet, down two and a half. Forward. Forward. Good.'], [26.3, B, '12 m. 먼지가 일어난다.', '40 feet… Picking up some dust.'], [31.0, B, '9 m. 그림자가 보인다. 오른쪽으로 조금 흐른다.', '30 feet… shadow. Drifting to the right a little.'], [39.0, H, '30초 남았다!', '30 seconds.']] },
  landed: { dur: 21.4, now: 1, lines: [[0, B, '접지등 켜짐! 엔진 정지.', 'Contact light. Okay, engine stop.'], [7.7, A, '휴스턴, 여기는 고요의 기지. 이글은 착륙했다.', 'Houston, Tranquility Base here. The Eagle has landed.'], [14.5, H, '알았다, 고요의 기지. 여기 사람들이 숨이 넘어갈 뻔했다. 이제야 숨을 쉰다. 고맙다!', "You got a bunch of guys about to turn blue. We're breathing again. Thanks a lot."]] },
  step: { dur: 13.0, wait: 60, lines: [[0, A, '이제 착륙선에서 발을 내딛겠다.', "I'm going to step off the LM now."], [3.8, A, '한 사람에게는 작은 한 걸음이지만,', "That's one small step for (a) man,"], [8.6, A, '인류에게는 위대한 도약입니다.', 'one giant leap for mankind.']] },
  dust: { dur: 16.7, wait: 40, lines: [[0, A, '발끝으로 흙을 가볍게 퍼 올릴 수 있다.', 'I can pick it up loosely with my toe.'], [5.3, A, '숯가루처럼 장화 바닥과 옆에 얇게 달라붙는다.', 'It does adhere in fine layers, like powdered charcoal…']] },
  buzz: { dur: 9.2, wait: 40, lines: [[0, B, '아름다운 풍경이다!', 'Beautiful view!'], [1.9, A, '정말 대단하지 않나?', "Isn't that something! Magnificent sight out here."], [6.9, B, '장엄한 황무지다.', 'Magnificent desolation.']] },
  plaque: { dur: 16.1, wait: 60, lines: [[0, A, '명판에는 이렇게 쓰여 있다.', 'Underneath it says:'], [3.0, A, '“서기 1969년 7월, 지구에서 온 사람들이 여기 달에 첫발을 디뎠다.”', '“Here men from the planet Earth first set foot upon the Moon, July 1969, A.D.”'], [11.8, A, '“우리는 온 인류를 위해 평화롭게 왔다.”', '“We came in peace for all mankind.”']] },
  clear: { dur: 12.7, lines: [[0, H, '안내 장치는 모두 좋다. 이륙을 허가한다.', "You're cleared for takeoff."], [8.6, B, '알았다. 우리가 활주로 1번이군.', "Roger. Understand. We're number one on the runway."]] },
  ascent: { dur: 34.5, now: 1, lines: [[0, B, '하강단 분리, 상승 엔진 준비, 진행!', 'Abort stage, engine arm ascent, proceed.'], [11.6, B, '아름다웠다! 초속 11 m로 올라간다.', 'That was beautiful. 26, 36 feet per second up.'], [19.0, B, '기수를 조금 숙인다. 아주 부드럽다.', 'Little pitch over. Very smooth.'], [27.3, B, '아주 조용하다. 저 아래 그 구덩이가 보인다.', "Very quiet ride. There's that one crater down there."]] },
  home: { dur: 14.2, wait: 60, lines: [[0, H, '아폴로 11호, 여기는 휴스턴. 어떻게 됐나?', 'Hello Apollo 11, Houston. How did it go?'], [7.0, '아폴로 11호', '돌아가면 머물 연구소 문을 열어 둬라, 찰리!', 'Time to open up the LRL doors, Charlie.'], [9.6, H, '알았다. 집으로 오고 있군. 먹을 것도 가득 채워 놨다.', "We got you coming home. It's well stocked."]] },
  visual: { dur: 10.9, lines: [[0, P, '우주선이 눈으로 보인다는 보고가 들어왔습니다!', 'Visual contact.'], [5.5, P, '회수하러 간 배 호닛호에서도 보입니다.', 'Visual contact from the recovery ship.']] },
  done: { dur: 20.5, now: 1, lines: [[0, P, '케네디 대통령의 1961년 연설이 화면에 떠 있습니다.', "President John F. Kennedy's message to Congress of May 1961."], [6.2, P, '“60년대가 끝나기 전에 사람을 달에 보내고, 무사히 지구로 데려오자.”', '“…landing a man on the Moon and returning him safely to Earth.”'], [17.6, P, '그 일을 해냈습니다.', 'That has been accomplished.']] },
};
for (const k in CLIPS) CLIPS[k].file = 'a11_' + k + '.mp3';

// 지금 장면에서 들려줄 교신들 (한 비행에 한 번씩)
export function cues(rk, trip, land) {
  const p = trip ? trip.phase : '';
  if (!land) {
    if (!trip) return rk.lifted && rk.t < 40 && rk.alt < 8000 ? ['liftoff'] : [];
    return { park: ['tli'], sep: ['ride'], td: ['ride'], coast: ['earth'], near: ['loi'], loi: ['loi'], done: rk.lunar.orbit ? ['perfect'] : [] }[p] || [];
  }
  if (land.splash) return ['done'];
  const v = land.eva, has = id => v && v.tasks.some(t => t.id === id && t.done);
  switch (land.phase) {
    case 'undock': return land.real > 5 ? ['wings'] : [];
    case 'doi': return ['swim'];
    case 'pdi': return ['pdi'];
    case 'brake': return land.k.alarm ? ['alarm'] : [];
    case 'approach': return ['go'];
    case 'final': return ['final'];
    case 'landed': return ['landed'];
    case 'eva': { const L = []; if (v && v.act && v.act.task.id === 'step') L.push('step'); if (has('step')) L.push('dust'); if (v && v.a[1] && v.a[1].up === 0) L.push('buzz'); if (has('flag')) L.push('plaque'); return L; }
    case 'prep': return ['clear'];
    case 'ascent': return ['ascent'];
    case 'home': return ['home'];
    case 'chute': return ['visual'];
  }
  return [];
}

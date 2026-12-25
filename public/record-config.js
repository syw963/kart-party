// 타임어택 기록 저장소(구글 Firebase) 주소. 비어 있으면 기록은 이 기기에만 남고, 순위 창에는 '아직 준비 중'이라고 나와요.
//  - Firebase 콘솔 → 프로젝트 설정 → 내 앱(웹)에 나오는 firebaseConfig의 projectId와 apiKey를 그대로 옮겨 적어요. 만드는 순서는 README의 '트랙 레코드 저장소'
//  - 이 apiKey는 비밀번호가 아니라 '어느 저장소인지' 알려 주는 이름표라 공개돼도 괜찮아요. 누가 무엇을 쓸 수 있는지는 firestore.rules가 막아요
window.KartRecordConfig = { project: 'kart-party-a48e4', key: 'AIzaSyDF-bEx5KiObDIAp0Izbdu4DuiqBeANfHs', admin: '관리자' }; // admin: 이상한 기록을 지울 수 있는 이름 (firestore.rules의 boss와 같게. 저장소를 만들자마자 이 이름으로 한 번 들어가서 비밀번호를 정해 둠)

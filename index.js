//  환경변수 불러오기
require ('dotenv').config();

// express 모듈
const express = require('express');

// crypto 모듈
const crypto = require('crypto');

// path 모듈
const path = require ('path');

//서버 생성
const app = express();

//포트 설정
const PORT = Number(process.env.PORT) || 3000;

// 뷰 엔진 설정
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// 정적 파일 서비스 설정
app.use(express.static(path.join(__dirname, 'public')));

// 바디파서
app.use(express.json()); // application/jasion 파싱
app.use(express.urlencoded({extended:true})); // application/x-www-form-urlencoded 파싱

// 세션 설정
const session = require('express-session');
app.use(session({
    secret: crypto.randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: true,
    cookie: {
        maxAge: 1000*60*60*24
    }

}));

// 모든 화면(ejs)에서 로그인 정보를 쓸 수 있게 넣어 둔다 (공통 머리말 header.ejs 에서 사용)
app.use((req,res,next)=>{
    res.locals.loginId = req.session.userid;
    res.locals.loginName = req.session.name;
    // 글보기·안내 화면의 [목록]이 갈 주소 : 마지막으로 본 목록 페이지 (적어 둔 게 없으면 첫 페이지)
    res.locals.listUrl = req.session.listUrl || '/board/list';
    next();
});

// 첫 화면 : 로그인 되어 있으면 게시판 목록, 아니면 로그인 페이지로 이동
// (세션을 읽어야 하므로 세션 설정 아래에 둔다)
app.get('/', (req,res) => {
    if( req.session.userid ) {
        return res.redirect('/board/list');
    }
    return res.redirect('/users/login');
});

// 라우터 미들웨어 등록
app.use('/users', require('./routes/userRoutes'));
app.use('/board', require('./routes/boardRoutes'));


// 서버 실행
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running on port:${PORT}`);
});
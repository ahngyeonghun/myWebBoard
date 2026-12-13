// express module 불러오기
const express = require('express');
// 라우터 생성
const router = express.Router();
//라우팅 설정
router.route('/reg')
.get((req,res)=>{
    res.render('register');

})
.post(async(req,res)=>{
    // post data 얻기
    const {userid, passwd, name, email} = req.body;
    if( !userid || !passwd || !name || !email) {
        return res.status(400).send('필 수값이 입력되지 않았습니다.');
    }
    //  mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    // 아이디 중복 여부 확인
    try{
        // 값은 ? 자리에 따로 넘긴다 (작은따옴표가 들어와도 SQL 이 깨지지 않는다)
        let sql =`select * from user where userid=?`;
        let [rows] = await dbConn.query(sql, [userid]);
        if( rows.length > 0) {
            console.error('중복 아이디')
            return res.render('register_res', {error : true, msg: '이미사용중인 아이디 입니다.' });
        }
    } catch(err) {
        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('쿼리 실행 오류');
    }
    // 사용자 추가
    try{
        // 이름에 작은따옴표가 있어도(예: O'Neil) 가입된다
        let sql = `insert into user values(?, password(?), ?, ?, now())`;
        let [results] = await dbConn.query(sql, [userid, passwd, name, email]);
        console.log('사용자 등록 성공:', results);
        return res.render('register_res', {error:false, name : name});
    } catch(err) {
        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('쿼리 실행 오류');

    }

});

//라우팅 설정
router.route('/login')
.get((req,res)=>{
    res.render('login');

})

.post(async(req,res)=>{
    // post data 얻기
    const {userid, passwd} = req.body;
    if( !userid || !passwd ) {
        return res.status(400).send('필 수값이 입력되지 않았습니다.');
    }
    //  mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    //  사용자 확인
    try{
        // 값은 SQL 문장에 직접 넣지 않고 ? 자리에 따로 넘긴다 (작은따옴표가 들어와도 SQL 이 깨지지 않는다)
        let sql =`select * from user where userid=? and passwd=password(?)`;
        let [rows] = await dbConn.query(sql, [userid, passwd]);
        if( rows.length == 0) {
            console.error('로그인 오류')
            return res.render('login_res', {error : true, msg: '아이디 또는 비밀번호가 일치하지 않습니다.' });
        }
        console.error('사용자 로그인:', userid);
        let name = rows[0].name;

        // 세션에 인증 정보 저장
        // 입력한 값이 아니라 DB 에 저장된 아이디를 넣는다 (대소문자가 가입할 때와 같게)
        req.session.userid = rows[0].userid;
        req.session.name = name;

        // 로그인에 성공하면 게시판 목록으로 이동
        return res.redirect('/board/list');
    } catch(err) {
        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('쿼리 실행 오류');
    }
});

// 로그아웃 : 세션을 지우고 로그인 페이지로 이동
router.route('/logout')
.get((req,res)=>{
    req.session.destroy(()=>{
        res.redirect('/users/login');
    });
});

router.route('/info')
.get((req,res)=>{
    //  세션에서 인증 정보 얻기
        let userid = req.session.userid;
        let name = req.session.name;
        if( !userid || !name ) {
            return res.status(401).send('로그인이 필요합니다.')
        }
        return res.status(200).send(`사용자 정보 ; ${userid} / ${name}`);

});


module.exports = router;
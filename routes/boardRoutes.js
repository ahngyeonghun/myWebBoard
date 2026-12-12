// express module 불러오기
const express = require('express');
// 라우터 생성
const router = express.Router();

// 로그인 검사 : /board 아래의 모든 주소(GET, POST)에서 가장 먼저 실행된다
router.use((req,res,next)=>{
    // 브라우저가 게시판 화면을 저장해 두지 않게 한다 (뒤로 가기 때 옛 화면이 나오지 않도록)
    res.set('Cache-Control', 'no-store');
    // 로그인이 안 되어 있으면 로그인 페이지로 이동
    if( !req.session.userid ) {
        return res.redirect('/users/login');
    }
    // 로그인이 되어 있으면 원래 가려던 주소의 코드로 넘어간다
    next();
});

// 주소로 들어온 번호(글번호, 페이지)를 숫자로 바꾼다
// 0 이상의 정수가 아니면 (예: abc, 1.5, 3 or idx=7) -1 을 돌려준다
function toNumber(value) {
    let num = Number(value);
    if( Number.isInteger(num) && num >= 0 ) return num;
    return -1;
}

//라우팅 설정
router.route('/write')
.get((req,res)=>{
    res.render('write');

})
.post(async(req,res)=>{
 // post data 얻기
    const {title, content} = req.body;
    // 작성자는 입력받지 않고 세션에 있는 로그인 아이디를 쓴다
    const userid = req.session.userid;
    if( !title || !content) {
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    //  mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    // 글 등록
    try{
        // 값은 ? 자리에 따로 넘긴다 (제목이나 내용에 작은따옴표가 있어도 등록된다)
        let sql = `insert into board values(NULL, ?, ?, ?,0,now(),'')`;
        let [results] = await dbConn.query(sql, [userid, title, content]);
        console.log('글 등록 성공:', results);
        // 등록에 성공하면 게시판 목록으로 이동
        return res.redirect('/board/list');
    } catch(err) {
        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('쿼리 실행 오류');

    }
});
// 글 목록 
router.route('/list{/*page}') // 선택적 파라메터로 page 받기
.get(async (req, res)=>{
    let page = req.params.page || 0 ;  //페이지 받기 
    // 변수 설정 
    let totalCount = 0;  //전체 글의 수 
    let pageCount = 5;  //피잊 당 글의 수
    let totalPage = 0; //전체 페이지 수 
    let offset = 0;    //페이지의 시작 글 위치 
    // db 연결
    let dbConn = require('../db/dbConnect');
    try{
        //전체 글의 수 조회
            let sql = 'select count(*) as cnt from board';
            let [results] = await dbConn.query(sql);
            totalCount = results[0].cnt;
            totalPage = Math.ceil(totalCount/pageCount);
            if( page < 0 ) page =0;
            if( page >= totalPage ) page = totalPage -1;
            offset = page * pageCount; 
    } catch(err) {
        console.error('전체 글수 조회 오류:', err);
        return res.status(400).send('전체 글수 조회 오류');

    }
    // 페이지 글 목록 조회
    try{
        let sql = `select idx, userid, title, reg_date, hit from board order by idx desc limit ${offset}, ${pageCount} `;
        let [rows] = await dbConn.query(sql);
        return res.render('list', {rows: rows, page: page, totalPage : totalPage});

    }
    catch(err) {
        console.error(`${page} 페이지 글 목록 조회 오류:`, err);
        return res.status(400).send ('게시판 목록 조회 오류');
    }

});
// 글 보기
router.route(`/view/:idx`)
.get(async (req, res)=>{
    let idx = toNumber(req.params.idx);
    // 글번호가 숫자가 아니면 SQL 을 실행하지 않는다
    if( idx < 0 ) return res.status(400).send('글이 존재하지 않습니다.');
    // db 연결
    let dbConn = require('../db/dbConnect');
    
    function nl12br(str){
        if(typeof str !== 'string' ) return str;
        return str.replace(/\n/g, '<br>');
    }

    try{
        // 조회수 올리기 : 글쓴이가 아닐 때만 1 올린다
        // 글을 읽기 전에 먼저 올려야 늘어난 조회수가 이 화면에 바로 보인다
        let hitSql = `update board set hit = hit + 1 where idx = ? and userid != ?`;
        await dbConn.query(hitSql, [idx, req.session.userid]);
        // 글 읽기
        let sql = `select * from board where idx = ?`;
        let [rows] = await dbConn.query(sql, [idx]);
        if(rows.length == 0 ) return res.status(400).send('글이 존재하지 않습니다.');//시간이 부족해서 템플릿 처리 안함
        
        // 줄바꿈 처리
        rows[0].content = nl12br(rows[0].content);
        return res.render('view', { row: rows[0]});
    }catch(err) {
        console.error(`${idx} 글번호 조회 오류:`, err);
        return res.status(400).send('글 조회 오류');
    }

});
// 글 수정
router.route('/edit/:idx')
.get(async (req, res)=>{
let idx = req.params.idx;
    // db 연결
    let dbConn = require('../db/dbConnect');

    try{
        let sql = `select * from board where idx = ${idx}`;
        let [rows] = await dbConn.query(sql);
        if(rows.length == 0 ) return res.status(400).send('글이 존재하지 않습니다.');//시간이 부족해서 템플릿 처리 안함
        
        return res.render('edit', { row: rows[0]});
    }catch(err) {
        console.error(`${idx} 글번호 조회 오류:`, err);
        return res.status(400).send('글 조회 오류');
    }
})
.post(async (req, res)=>{
    // 글 번호 파라메터
    let idx = req.params.idx;
    // post data 얻기
    const {userid, title, content} = req.body;
    if( !userid || !title || !content) {
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    //  mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    // 글 수정
    try{
        let sql = `update board set title='${title}', content='${content}' where idx = ${idx}`;
        let [results] = await dbConn.query(sql);
        return res.render('edit_res', {error:false});
    } catch(err) {
        console.error('업데이트 쿼리 실행 오류:', err);
        return res.render('edit_res',{error:true});

    }
});
// 글 삭제
router.route('/del/:idx')
.get(async (req, res)=>{
    let idx = req.params.idx;
    return res.render('del');
})
.post(async (req, res)=>{
    let idx = req.params.idx;

    //  mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    // 글 삭제
    try{
        let sql = `delete from board where idx = ${idx}`;
        let [results] = await dbConn.query(sql);
        return res.render('del_res', {error:false});
    } catch(err) {
        console.error('업데이트 쿼리 실행 오류:', err);
        return res.render('del_res',{error:true});

    }
});

module.exports = router;
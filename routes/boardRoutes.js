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

// 작성자 검사 : 수정(GET, POST)과 삭제(GET, POST) 네 곳에서 똑같이 부른다
// 통과하면 그 글(row)을 돌려준다
// 통과하지 못하면 안내 화면(msg.ejs)을 보내고 null 을 돌려준다 → 부른 쪽은 바로 return 한다
async function checkWriter(req, res) {
    // 1. 글번호가 0 이상의 정수인지
    let idx = toNumber(req.params.idx);
    if( idx < 0 ) {
        res.render('msg', {message: '글이 존재하지 않습니다.'});
        return null;
    }
    // 2. 그 글이 있는지
    let dbConn = require('../db/dbConnect');
    let [rows] = await dbConn.query(`select * from board where idx = ?`, [idx]);
    if( rows.length == 0 ) {
        res.render('msg', {message: '글이 존재하지 않습니다.'});
        return null;
    }
    // 3. DB 에 저장된 작성자와 로그인한 아이디가 같은지 (요청에 들어온 userid 는 믿지 않는다)
    if( rows[0].userid != req.session.userid ) {
        res.render('msg', {message: '작성자만 수정·삭제할 수 있습니다.'});
        return null;
    }
    return rows[0];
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
    // 페이지 받기 : 0 이상의 정수가 아니면 (없음, abc, 1.5, 1/2) -1 이 되고, 아래에서 첫 페이지로 바꾼다
    let page = toNumber(req.params.page);
    // 검색 조건 받기 : 주소 뒤의 ?type=userid&keyword=kim (검색하지 않으면 keyword 는 빈 글자)
    let keyword = req.query.keyword;
    if( typeof keyword != 'string' ) keyword = '';  // 없거나, 같은 이름이 두 번 와서 배열이 된 경우
    keyword = keyword.trim();                        // 앞뒤 빈칸 지우기 (빈칸만 넣으면 전체 목록)
    // 검색할 열 : 주소의 type 값을 SQL 에 그대로 넣지 않고, 정해진 두 열 중에서 고른다
    let type = (req.query.type == 'userid') ? 'userid' : 'title';
    let where = '';    // 검색 조건 (검색하지 않으면 빈 글자 → 전체 글)
    let values = [];   // where 의 ? 자리에 넣을 값
    let search = '';   // 페이지 번호 링크와 [목록] 주소 뒤에 붙일 검색 조건
    if( keyword != '' ) {
        where = `where ${type} like ?`;
        // like 의 % : 앞뒤에 아무 글자가 와도 된다는 뜻 → 검색어가 들어 있는 글
        values = ['%' + keyword + '%'];
        // encodeURIComponent : &, %, # 가 든 검색어도 다음 페이지에 그대로 전달되게 바꾼다
        search = '?type=' + type + '&keyword=' + encodeURIComponent(keyword);
    }
    // 변수 설정 
    let totalCount = 0;  //전체 글의 수 
    let pageCount = 5;  //피잊 당 글의 수
    let totalPage = 0; //전체 페이지 수 
    let offset = 0;    //페이지의 시작 글 위치 
    // db 연결
    let dbConn = require('../db/dbConnect');
    try{
        //전체 글의 수 조회 (검색 중이면 검색 조건에 맞는 글의 수)
            let sql = `select count(*) as cnt from board ${where}`;
            let [results] = await dbConn.query(sql, values);
            totalCount = results[0].cnt;
            totalPage = Math.ceil(totalCount/pageCount);
            // 페이지 범위 맞추기 : 너무 크면 마지막 페이지, 0 보다 작으면 첫 페이지
            // (글이 0개면 마지막 페이지가 -1 이 되므로 0 보다 작은지는 그다음에 검사한다)
            if( page >= totalPage ) page = totalPage -1;
            if( page < 0 ) page =0;
            offset = page * pageCount; 
    } catch(err) {
        console.error('전체 글수 조회 오류:', err);
        return res.status(400).send('전체 글수 조회 오류');

    }
    // 페이지 글 목록 조회
    try{
        // 글 수를 셀 때와 같은 where, 같은 값을 쓴다
        let sql = `select idx, userid, title, reg_date, hit from board ${where} order by idx desc limit ${offset}, ${pageCount} `;
        let [rows] = await dbConn.query(sql, values);
        // 목록 조회에 성공했으니 지금 보여 주는 목록 주소를 세션에 적어 둔다
        // (글보기·안내 화면의 [목록]과 수정·삭제 뒤 이동에 쓴다. 실제로 보여 준 페이지 번호로 적는다)
        // 검색 중이면 검색 조건도 붙여서, [목록]을 누르면 검색 결과로 돌아온다
        req.session.listUrl = '/board/list/' + page + search;
        return res.render('list', {rows: rows, page: page, totalPage : totalPage, type: type, keyword: keyword, search: search});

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
    if( idx < 0 ) return res.render('msg', {message: '글이 존재하지 않습니다.'});
    // db 연결
    let dbConn = require('../db/dbConnect');
    // (줄바꿈을 <br> 로 바꾸던 nl12br 은 뺐다. 줄바꿈은 style.css 의 white-space: pre-wrap 으로 보여 준다)

    // 댓글을 등록·삭제한 뒤 이 글로 돌아온 것인지 (댓글 라우터가 세션에 글번호를 적어 둔다)
    // 한 번 확인하면 바로 지운다 → 다음에 이 글을 새로 열 때는 조회수가 다시 오른다
    let fromComment = (req.session.noHitIdx == idx);
    req.session.noHitIdx = null;

    try{
        // 조회수 올리기 : 글쓴이가 아닐 때만 1 올린다 (댓글을 쓰고 돌아온 것이면 올리지 않는다)
        // 글을 읽기 전에 먼저 올려야 늘어난 조회수가 이 화면에 바로 보인다
        if( !fromComment ) {
            let hitSql = `update board set hit = hit + 1 where idx = ? and userid != ?`;
            await dbConn.query(hitSql, [idx, req.session.userid]);
        }
        // 글 읽기
        let sql = `select * from board where idx = ?`;
        let [rows] = await dbConn.query(sql, [idx]);
        if(rows.length == 0 ) return res.render('msg', {message: '글이 존재하지 않습니다.'});// 안내 화면(msg.ejs)으로 보여 준다

        // 이 글에 달린 댓글 읽기 (먼저 쓴 댓글이 위에 오게)
        let commentSql = `select * from comment where board_idx = ? order by idx asc`;
        let [comments] = await dbConn.query(commentSql, [idx]);
        return res.render('view', { row: rows[0], comments: comments});
    }catch(err) {
        console.error(`${idx} 글번호 조회 오류:`, err);
        return res.status(400).send('글 조회 오류');
    }

});
// 글 수정
router.route('/edit/:idx')
.get(async (req, res)=>{
let idx = req.params.idx;

    try{
        // 작성자 검사 (통과하지 못하면 안내 화면이 이미 나갔으므로 여기서 끝낸다)
        let row = await checkWriter(req, res);
        if( !row ) return;
        
        return res.render('edit', { row: row});
    }catch(err) {
        console.error(`${idx} 글번호 조회 오류:`, err);
        return res.status(400).send('글 조회 오류');
    }
})
.post(async (req, res)=>{
    // 글 번호 파라메터
    let idx = req.params.idx;
    // post data 얻기 (작성자는 받지 않는다. 작성자는 DB 에 저장된 값으로 확인한다)
    const {title, content} = req.body;
    if( !title || !content) {
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    //  mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    // 글 수정
    try{
        // 작성자 검사
        let row = await checkWriter(req, res);
        if( !row ) return;
        let sql = `update board set title=?, content=? where idx = ?`;
        let [results] = await dbConn.query(sql, [title, content, row.idx]);
        // 수정에 성공하면 적어 둔 목록 주소(원래 보던 페이지)로 이동
        return res.redirect(res.locals.listUrl);
    } catch(err) {
        console.error('업데이트 쿼리 실행 오류:', err);
        return res.render('edit_res',{error:true});

    }
});
// 글 삭제
router.route('/del/:idx')
.get(async (req, res)=>{
    let idx = req.params.idx;
    try{
        // 작성자 검사 : 작성자가 아니면 삭제 확인 화면도 보여 주지 않는다
        let row = await checkWriter(req, res);
        if( !row ) return;
        return res.render('del');
    }catch(err) {
        console.error(`${idx} 글번호 조회 오류:`, err);
        return res.status(400).send('글 조회 오류');
    }
})
.post(async (req, res)=>{
    let idx = req.params.idx;

    //  mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    // 글 삭제
    try{
        // 작성자 검사
        let row = await checkWriter(req, res);
        if( !row ) return;
        let sql = `delete from board where idx = ?`;
        let [results] = await dbConn.query(sql, [row.idx]);
        // 그 글에 달린 댓글도 함께 지운다
        let commentSql = `delete from comment where board_idx = ?`;
        await dbConn.query(commentSql, [row.idx]);
        // 삭제에 성공하면 적어 둔 목록 주소(원래 보던 페이지)로 이동
        // 그 페이지가 없어졌으면 목록에서 마지막 페이지로 바꿔 보여 준다
        return res.redirect(res.locals.listUrl);
    } catch(err) {
        console.error('업데이트 쿼리 실행 오류:', err);
        return res.render('del_res',{error:true});

    }
});

// 댓글 등록 : 글보기 아래의 댓글 입력 칸에서 보낸다 (주소의 번호 = 어느 글의 댓글인지)
router.route('/comment/:idx')
.post(async (req, res)=>{
    // 글번호가 0 이상의 정수가 아니면 SQL 을 실행하지 않는다
    let idx = toNumber(req.params.idx);
    if( idx < 0 ) return res.render('msg', {message: '글이 존재하지 않습니다.'});
    // post data 얻기 : 내용만 받는다 (작성자는 세션의 로그인 아이디)
    const {content} = req.body;
    // 내용이 없거나 빈칸뿐이면 등록하지 않는다
    if( typeof content != 'string' || content.trim() == '' ) {
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    //  mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    try{
        // 그 글이 있는지 확인 (없는 글에는 댓글을 달지 않는다)
        let [rows] = await dbConn.query(`select idx from board where idx = ?`, [idx]);
        if( rows.length == 0 ) return res.render('msg', {message: '글이 존재하지 않습니다.'});
        // 댓글 저장 : 값은 ? 자리에 따로 넘긴다
        let sql = `insert into comment (board_idx, userid, content, reg_date) values(?, ?, ?, now())`;
        await dbConn.query(sql, [idx, req.session.userid, content]);
        // 등록하면 그 글보기로 돌아간다 (글을 새로 연 것이 아니므로 조회수는 올리지 않게 표시해 둔다)
        req.session.noHitIdx = idx;
        return res.redirect('/board/view/' + idx);
    } catch(err) {
        console.error('댓글 등록 오류:', err);
        return res.status(400).send('댓글 등록 오류');
    }
});

// 댓글 삭제 : 댓글 작성자만 지울 수 있다 (주소의 번호 = 댓글 번호)
router.route('/comment/del/:idx')
.post(async (req, res)=>{
    // 댓글 번호가 0 이상의 정수가 아니면 SQL 을 실행하지 않는다
    let idx = toNumber(req.params.idx);
    if( idx < 0 ) return res.render('msg', {message: '댓글이 존재하지 않습니다.'});
    //  mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    try{
        // 그 댓글이 있는지
        let [rows] = await dbConn.query(`select * from comment where idx = ?`, [idx]);
        if( rows.length == 0 ) return res.render('msg', {message: '댓글이 존재하지 않습니다.'});
        // DB 에 저장된 댓글 작성자와 로그인한 아이디가 같은지 (글의 작성자 검사와 같은 방법)
        if( rows[0].userid != req.session.userid ) {
            return res.render('msg', {message: '댓글 작성자만 삭제할 수 있습니다.'});
        }
        await dbConn.query(`delete from comment where idx = ?`, [idx]);
        // 지우면 그 댓글이 달려 있던 글보기로 돌아간다 (조회수는 올리지 않게 표시해 둔다)
        req.session.noHitIdx = rows[0].board_idx;
        return res.redirect('/board/view/' + rows[0].board_idx);
    } catch(err) {
        console.error('댓글 삭제 오류:', err);
        return res.status(400).send('댓글 삭제 오류');
    }
});

module.exports = router;
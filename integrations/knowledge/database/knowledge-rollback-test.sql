BEGIN;
GRANT nexus_knowledge_writer TO postgres WITH SET TRUE, INHERIT FALSE;
SET LOCAL ROLE nexus_knowledge_writer;
PREPARE kb_test(text) AS
WITH input AS (
 SELECT convert_from(decode($1::text,'base64'),'UTF8')::jsonb p
), incoming AS (
 SELECT p->>'title' title,p->>'category' category,p->>'hash' content_hash,
 'workspace-upload:'||(p->>'hash') source_key,p->'chunks' chunks
 FROM input WHERE p->>'action'='ingest' AND p->>'hash' ~ '^[a-f0-9]{64}$'
 AND length(p->>'title') BETWEEN 1 AND 150 AND p->>'category' IN ('policy','manual','faq','sop','other')
 AND CASE WHEN jsonb_typeof(p->'chunks')='array' THEN jsonb_array_length(p->'chunks') BETWEEN 1 AND 40 ELSE false END
), inserted_doc AS (
 INSERT INTO nexus_knowledge.documents(source_key,title,category,content_hash)
 SELECT source_key,title,category,content_hash FROM incoming
 ON CONFLICT(source_key,content_hash) DO NOTHING
 RETURNING id,source_key,title,category,content_hash,created_at
), inserted_chunks AS (
 INSERT INTO nexus_knowledge.chunks(document_id,chunk_index,content,source_section,embedding_model,embedding)
 SELECT d.id,(e.ord-1)::int,e.item->>'content',e.item->>'section','all-minilm:22m',
 (e.item->'embedding')::text::extensions.vector(384)
 FROM inserted_doc d CROSS JOIN incoming i CROSS JOIN LATERAL jsonb_array_elements(i.chunks) WITH ORDINALITY e(item,ord)
 RETURNING document_id
), matched AS (
 SELECT d.id,d.source_key,d.title,d.category,d.content_hash,d.created_at,
 (SELECT count(*) FROM nexus_knowledge.chunks c WHERE c.document_id=d.id)::int chunk_count
 FROM nexus_knowledge.documents d JOIN incoming i ON d.source_key=i.source_key AND d.content_hash=i.content_hash
), confirmed AS (
 SELECT d.*,(SELECT count(*) FROM inserted_chunks c WHERE c.document_id=d.id)::int chunk_count FROM inserted_doc d
 UNION ALL SELECT * FROM matched
), list_rows AS (
 SELECT d.id,d.title,d.source_key,d.category,d.created_at,
 (SELECT count(*) FROM nexus_knowledge.chunks c WHERE c.document_id=d.id)::int chunk_count
 FROM nexus_knowledge.documents d CROSS JOIN input i WHERE i.p->>'action'='list'
), search_input AS MATERIALIZED (
 SELECT (p->'embedding')::text::extensions.vector(384) query_vector FROM input WHERE p->>'action'='search'
), ranked AS (
 SELECT d.id document_id,d.title,d.category,c.source_section section,c.chunk_index,c.content,
 1-(c.embedding OPERATOR(extensions.<=>) s.query_vector) similarity
 FROM search_input s CROSS JOIN nexus_knowledge.chunks c JOIN nexus_knowledge.documents d ON d.id=c.document_id
 WHERE c.embedding_model='all-minilm:22m'
 AND (c.embedding OPERATOR(extensions.<=>) s.query_vector) <= 0.65
 ORDER BY similarity DESC,d.id,c.chunk_index LIMIT 5
)
SELECT CASE WHEN p->>'action'='list' THEN 'listed' WHEN p->>'action'='search' THEN 'searched'
 WHEN EXISTS(SELECT 1 FROM inserted_doc) THEN 'indexed'
 WHEN EXISTS(SELECT 1 FROM matched WHERE chunk_count>0) THEN 'already_indexed'
 ELSE 'conflict' END status,
 CASE WHEN p->>'action'='list' THEN (SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.created_at DESC,l.id),'[]'::jsonb) FROM list_rows l) END documents,
 CASE WHEN p->>'action'='search' THEN (SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.similarity DESC,r.document_id,r.chunk_index),'[]'::jsonb) FROM ranked r) END sources,
 (SELECT to_jsonb(c) FROM confirmed c LIMIT 1) document
FROM input;

DO $test$
DECLARE
 v jsonb := ('[1,'||repeat('0,',382)||'0]')::jsonb;
 w jsonb := ('[0,1,'||repeat('0,',381)||'0]')::jsonb;
 h text := repeat('7',64);
 payload jsonb;
 r record;
 did uuid;
BEGIN
 EXECUTE format('EXECUTE kb_test(%L)',encode(convert_to('{"action":"list"}','UTF8'),'base64')) INTO r;
 IF r.status <> 'listed' OR jsonb_typeof(r.documents)<>'array' THEN RAISE EXCEPTION 'List failed'; END IF;
 payload := jsonb_build_object('action','ingest','hash',h,'title','Rollback knowledge test fixture','category','other',
 'chunks',jsonb_build_array(jsonb_build_object('content','Test vector one','section','Text','embedding',v),
 jsonb_build_object('content','Test vector two','section','Text','embedding',w)));
 EXECUTE format('EXECUTE kb_test(%L)',encode(convert_to(payload::text,'UTF8'),'base64')) INTO r;
 IF r.status <> 'indexed' OR (r.document->>'chunk_count')::int <> 2 THEN RAISE EXCEPTION 'Insert failed'; END IF;
 did := (r.document->>'id')::uuid;
 EXECUTE format('EXECUTE kb_test(%L)',encode(convert_to(payload::text,'UTF8'),'base64')) INTO r;
 IF r.status <> 'already_indexed' OR (r.document->>'id')::uuid <> did OR (r.document->>'chunk_count')::int <> 2 THEN RAISE EXCEPTION 'Retry failed'; END IF;
 EXECUTE format('EXECUTE kb_test(%L)',encode(convert_to(jsonb_build_object('action','search','embedding',v)::text,'UTF8'),'base64')) INTO r;
 IF r.status <> 'searched' OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.sources) s WHERE s->>'document_id'=did::text AND s->>'content'='Test vector one' AND (s->>'similarity')::float8>0.99) THEN RAISE EXCEPTION 'Search failed'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(r.sources) s WHERE s->>'document_id'=did::text AND s->>'content'='Test vector two') THEN RAISE EXCEPTION 'Threshold failed'; END IF;
 BEGIN
  payload := jsonb_build_object('action','ingest','hash',repeat('8',64),'title','Rollback bad dimension fixture','category','other','chunks',jsonb_build_array(jsonb_build_object('content','Bad vector','section','Text','embedding',jsonb_build_array(1,2))));
  EXECUTE format('EXECUTE kb_test(%L)',encode(convert_to(payload::text,'UTF8'),'base64')) INTO r;
  RAISE EXCEPTION 'Bad vector accepted';
 EXCEPTION WHEN data_exception THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM nexus_knowledge.documents WHERE content_hash=repeat('8',64)) THEN RAISE EXCEPTION 'Partial write'; END IF;
 IF has_table_privilege(current_user,'nexus_knowledge.documents','UPDATE') OR has_table_privilege(current_user,'nexus_knowledge.documents','DELETE') THEN RAISE EXCEPTION 'Unexpected write privilege'; END IF;
END
$test$;
DEALLOCATE kb_test;
ROLLBACK;
SELECT 'knowledge SQL rollback tests passed' AS result;

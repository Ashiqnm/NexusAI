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

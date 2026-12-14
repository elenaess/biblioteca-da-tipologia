-- Retire converted PDF/EPUB/HTML readers without deleting original files,
-- chapters, publications, comments or reading history.
update public.book_readers
set processing_status = 'failed', message = 'Leitura automática desativada.'
where format not in ('markdown','txt');

alter policy reader_read on public.book_readers using (
 format in ('markdown','txt') and exists(select 1 from public.books b where b.id=book_id)
);
alter policy chapter_read on public.book_chapters using (
 exists(select 1 from public.book_readers r where r.book_id=book_chapters.book_id
 and r.format in ('markdown','txt') and r.processing_status='ready')
 and exists(select 1 from public.books b where b.id=book_chapters.book_id)
);

-- Keep the original path as a concurrency check, not the source of the text.
create or replace function public.save_book_reader(p_book uuid,p_manifest jsonb,p_chapters jsonb)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if not private.is_editor() then raise exception 'Sem permissão.';end if;
 if coalesce(p_manifest->>'format','') not in ('markdown','txt') then
   raise exception 'Leitura rápida aceita apenas Markdown ou TXT.';
 end if;
 perform 1 from public.books where id=p_book and file_path is not distinct from (p_manifest->>'source_path') for update;
 if not found then raise exception 'A ficha do livro mudou. Recarregue antes de importar.';end if;
 if jsonb_array_length(p_chapters)>2000 then raise exception 'Livro grande demais.';end if;
 delete from public.book_readers where book_id=p_book;
 insert into public.book_readers(book_id,revision,source_path,format,processing_status,message,metadata,toc,chapters)
 values(p_book,(p_manifest->>'revision')::uuid,p_manifest->>'source_path',p_manifest->>'format',p_manifest->>'processing_status',coalesce(p_manifest->>'message',''),coalesce(p_manifest->'metadata','{}'),coalesce(p_manifest->'toc','[]'),coalesce(p_manifest->'chapters','[]'));
 insert into public.book_chapters(book_id,id,title,"order",html,plain_text,text_length,error)
 select p_book,c->>'id',c->>'title',(c->>'order')::integer,c->>'html',c->>'plainText',(c->>'textLength')::integer,coalesce((c->>'error')::boolean,false) from jsonb_array_elements(p_chapters)c;
end;$$;

-- Compatibility with older clients that still compare source_path to file_path.
create function public.sync_quick_reader_original_path() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 update public.book_readers set source_path=new.file_path
 where book_id=new.id and format in ('markdown','txt');
 return new;
end;$$;
create trigger sync_quick_reader_original_path
after update of file_path on public.books for each row
when (old.file_path is distinct from new.file_path)
execute function public.sync_quick_reader_original_path();

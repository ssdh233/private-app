-- /anime: 小説 and Web小説 are folded into ラノベ.
update public.anime set source = 'ラノベ' where source in ('小説', 'Web小説');

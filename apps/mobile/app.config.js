module.exports=({config})=>{
 if(process.env.MIGRATION_APK_PREVIEW!=="1")return config;
 return {...config,name:"Biblioteca (Prévia)",scheme:["bibliotecadatipologia-migration"],android:{...config.android,package:"br.org.bibliotecadatipologia.migration"},ios:{...config.ios,bundleIdentifier:"com.elenabiblioteca.tipologia.migration"}};
};

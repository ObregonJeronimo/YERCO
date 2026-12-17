# Pruebas sintéticas con la API oficial de reglas de Firebase. No escribe documentos ni publica reglas.
# Desde la raíz del repositorio, en PowerShell 7.5+ con gcloud y ADC configurados para el proyecto.
$ErrorActionPreference='Stop'
$env:CLOUDSDK_CORE_DISABLE_PROMPTS='1'
$env:CLOUDSDK_COMPONENT_MANAGER_DISABLE_UPDATE_CHECK='true'
$env:CLOUDSDK_CORE_DISABLE_FILE_LOGGING='true'
$env:CLOUDSDK_CORE_DISABLE_USAGE_REPORTING='true'
$cred=& gcloud auth application-default print-access-token --quiet 2>$null
if($LASTEXITCODE -ne 0 -or !$cred){throw 'No hay sesión ADC disponible'}
$project='yerco-bb620'
$root="https://firebaserules.googleapis.com/v1/projects/$project"
function Invoke-YercoRules($action,$endpoint,$payload=$null){
 if($action -ne "POST" -or $endpoint -cne "${root}:test"){throw 'Revisar destino'}
 $options=@{Method=$action;Uri=$endpoint;Headers=@{Authorization="Bearer $cred";'x-goog-user-project'=$project};TimeoutSec=15;MaximumRedirection=0;SkipHttpErrorCheck=$true}
 if($null -ne $payload){$options.Body=($payload|ConvertTo-Json -Depth 32 -Compress);$options.ContentType='application/json; charset=utf-8'}
 $response=Invoke-WebRequest @options
 $obj=$response.Content|ConvertFrom-Json -AsHashtable -DateKind String
 if($response.StatusCode -ne 200){$msg=($obj.error.message -replace '[^ ]+@[^ ]+','correo');throw "Rules $($response.StatusCode) $($msg.Substring(0,[math]::Min(320,$msg.Length)))"}
 return $obj
}
$local=[IO.File]::ReadAllText((Join-Path $PWD 'firestore.rules'))
$source=@{files=@(@{name='firestore.rules';content=$local})}
function New-YercoCase($method,$allow,$role,$data=$null,$before=$null,$path='egresos/gasto1'){
 $req=@{method=$method;path="/databases/(default)/documents/$path";time='2026-12-16T15:01:00Z'}
 $case=@{request=$req;expectation=$allow}
 if($role -ne 'anonimo'){
    $email=if($role -eq 'titular'){[regex]::Match($local,"email.lower\(\) == '([^']+)'").Groups[1].Value}else{"$role@example.invalid"}
    $req.auth=@{uid='prueba';token=@{email=$email;email_verified=$true}}
    $case.functionMocks=@(@{function='exists';args=@(@{anyValue=@{}});result=@{value=($role -eq 'admin')}})
 }
 if($data){$req.resource=@{data=$data;id='gasto1'}}
 if($before){$case.resource=@{data=$before;id='gasto1'}}
 return $case
}
$mensual=@{monto=1200;autor='prueba';fecha='2026-11-01';fijo=$true;fin='2027-10';periodo='fijo';nombre='Gasto de prueba';creadoEn='2026-12-16T15:01:00Z'}
$unico=$mensual.Clone();$unico.periodo='2026-11';$unico.fin='2026-11';$unico.fijo=$false
$auditoria=@{modificadoPor='prueba';modificadoEn='2026-12-16T15:01:00Z'}
$freno=$mensual+$auditoria+@{freno='2026-12'}
$anulado=$unico+$auditoria+@{anulado=$true}
$reemplazo=$freno.Clone();$reemplazo.monto=2500
$invalido=$unico.Clone();$invalido.monto=0
$tercero=$mensual.Clone();$tercero.autor='otra'
$sinSello=$mensual.Clone();$sinSello.creadoEn='2026-12-15T00:00:00Z'
$otroMes=$unico.Clone();$otroMes.periodo='2026-07'
$malDia=$mensual.Clone();$malDia.fecha='2026-11-00'
$malFin=$mensual.Clone();$malFin.fin='2026-09'
$antes=$freno.Clone();$antes.freno='2026-10'
$despues=$freno.Clone();$despues.freno='2027-11'
$ultimo=$freno.Clone();$ultimo.freno='2027-10'
$primero=$freno.Clone();$primero.freno='2026-11'
$pedido=@{cliente='Prueba';telefono='12345678';items=@(@{id='item';cantidad=1;precio=3000});total=3000;estado='pendiente';origen='web';creadoEn='2026-12-16T15:01:00Z'}
$propio=$pedido+@{clienteAuthUid='prueba';puntosUsar=50;puntosDescuento=1250}
$cases=@(
 New-YercoCase create ALLOW usuario $propio $null 'pedidos/p1'
 New-YercoCase create ALLOW usuario $pedido $null 'pedidos/p1'
 New-YercoCase create DENY usuario ($pedido+@{clienteAuthUid='otro'}) $null 'pedidos/p1'
 New-YercoCase create DENY usuario ($pedido+@{puntosUsar=50}) $null 'pedidos/p1'
 New-YercoCase create DENY usuario ($propio+@{ventaId='x'}) $null 'pedidos/p1'
 New-YercoCase create DENY usuario ($propio+@{puntosEstado='aplicado'}) $null 'pedidos/p1'
 New-YercoCase get ALLOW usuario $null $null 'puntos/prueba'
 New-YercoCase get DENY usuario $null $null 'puntos/otro'
 New-YercoCase get ALLOW usuario $null $null 'puntos/prueba/movs/m'
 New-YercoCase create DENY usuario @{saldo=50} $null 'puntos/prueba'
 New-YercoCase create DENY usuario @{puntos=50} $null 'puntos/prueba/movs/m'
 New-YercoCase create DENY admin $malDia
 New-YercoCase create DENY admin $malFin
 New-YercoCase update DENY admin $antes $mensual
 New-YercoCase update DENY admin $despues $mensual
 New-YercoCase update ALLOW admin $ultimo $mensual
 New-YercoCase update ALLOW admin $primero $mensual
 foreach($role in 'anonimo','usuario','admin','titular'){
    $perm=if($role -in 'admin','titular'){'ALLOW'}else{'DENY'}
    New-YercoCase get $perm $role $null $unico
    New-YercoCase list $perm $role $null $null 'egresos/gasto1'
    New-YercoCase create $perm $role $mensual
    New-YercoCase create $perm $role $unico
    New-YercoCase update $perm $role $freno $mensual
    New-YercoCase update $perm $role $anulado $unico
    New-YercoCase delete DENY $role $null $unico
    New-YercoCase get $perm $role $null $null 'ventas/venta1'
    New-YercoCase get $perm $role $null $null 'ventasMayoristas/venta1'
    New-YercoCase get $perm $role $null $null 'insumos/insumo1'
 }
 New-YercoCase create DENY admin $invalido
 New-YercoCase create DENY admin $tercero
 New-YercoCase create DENY admin $otroMes
 New-YercoCase create DENY admin $sinSello
 New-YercoCase create DENY admin ($unico+@{otro=5})
 New-YercoCase update DENY admin $reemplazo $mensual
 New-YercoCase update DENY admin $anulado $mensual
 New-YercoCase update DENY admin $freno $unico
 New-YercoCase update DENY admin $mensual $freno
 New-YercoCase update DENY admin $unico $anulado
 New-YercoCase get ALLOW anonimo $null $null 'productos/p1'
)
function Test-YercoSuite($src){
 $result=Invoke-YercoRules POST "${root}:test" @{source=$src;testSuite=@{testCases=$cases}}
 $n=$result.testResults.Count
 $bad=0
 for($i=0;$i -lt $n;$i++){
   $x=$result.testResults[$i]
   if($x.state -ne 'SUCCESS'){
    $ca=$cases[$i]; $bad++; "Falló $i $($ca.request.method) $($ca.expectation) línea $($x.errorPosition.line)"
   }
 }
 "$($n-$bad)/$($cases.Count) correctas. Diagnósticos de compilación $($result.issues.Count)"
 if($bad -or $n -ne $cases.Count -or $result.issues.Count){throw 'Pruebas de permisos incompletas'}
}
Test-YercoSuite $source

// Region relaxations bound the score. Layered DP retains all states that can improve the incumbent.
#define main gate_search_entry
#include "search.cpp"
#undef main
#include <immintrin.h>
struct Price {int attack,defense,key,gold;};
const vector<Price> prices={{0,0,0,0},{12,20,15,0},{13,24,26,0},{15,24,40,0},
    {13,24,55,0},{13,24,75,0},{13,24,40,5},{13,24,40,12},{13,24,30,20},
    {13,24,50,30},{13,24,65,45},{14,23,75,60},{12,20,20,60},{15,25,0,25},
    {10,20,15,5},{17,27,30,6},{16,25,55,12},{14,24,32,35},{14,22,38,55}};
constexpr int maxP=24;
struct Bounds {int v[maxP]{};};
int shopAttack,shopDefense,shopHealth,shopKeys,spent;
Bounds bossConst,bossDeadConst;
struct Group {
    vector<int> members,gates;
    int bits[limit]{}, totalAtk=0,totalDef=0;
    Mask mask;
    vector<Bounds> table;
    int idx(const State&s)const{
        int result=0,offset=0;
        for(int w=0;w<3;w++){if(!mask.a[w])continue;result|=_pext_u64(s.done.a[w],mask.a[w])<<offset;offset+=__builtin_popcountll(mask.a[w]);}
        return result;
    }
    void build(){
        Mask local,entry;
        for(int i:members){
            local.set(i);int t=typ[i];
            if(t>=200||t==81||t==83){bits[i]=1<<gates.size();gates.push_back(i);mask.set(i);}
            if(t==27||t==35)totalAtk+=t==27?1:5;
            if(t==28||t==36)totalDef+=t==28?1:5;
        }
        for(int i:members){
            bool ext=start.has(i);
            for(int w=0;w<3;w++)ext|=bool(nb[i].a[w]&~local.a[w]);
            if(ext)entry.set(i);
        }
        int size=1<<gates.size();table.resize(size);
        for(int m=size-1;m>=0;m--){
            // Grant access at every regional boundary. Grant every external stat immediately.
            Mask seen=entry, todo=entry;
            while(true){
                int k=-1;for(int w=0;w<3;w++)if(todo.a[w]){k=w*64+__builtin_ctzll(todo.a[w]);break;}
                if(k<0)break;
                todo.a[k/64]&=~(Word(1)<<(k%64));
                if(bits[k]&&!(m&bits[k]))continue;
                for(int w=0;w<3;w++){
                    Word newly=nb[k].a[w]&local.a[w]&~seen.a[w];seen.a[w]|=newly;todo.a[w]|=newly;
                }
            }
            int a=0,d=0,keys=0,money=0,hp=0;
            for(int i:members){
                int t=typ[i];
                if(bits[i]){if(m&bits[i]){money+=t>=200;keys-=t==81;}continue;}
                if(!seen.has(i))continue;
                if(t==27||t==35)a+=t==27?1:5;
                if(t==28||t==36)d+=t==28?1:5;
                keys+=t==21; if(t==31)hp+=300;
            }
            for(int j=0;j<(int)prices.size();j++){
                auto p=prices[j];table[m].v[j]=hp+a*p.attack+d*p.defense+keys*p.key+money*p.gold;
            }
            for(int i:gates)if(!(m&bits[i])&&seen.has(i)){
                int c=i==warden?0:cost(typ[i],27+shopAttack-totalAtk+a,17+shopDefense-totalDef+d);
                const Bounds& after=table[m|bits[i]];
                for(int j=0;j<(int)prices.size();j++)table[m].v[j]=max(table[m].v[j],after.v[j]-c);
            }
        }
    }
    void projected(ifstream& input){
        array<bool,limit> owned{};
        for(int i:members){
            owned[i]=true;
            if(typ[i]>=200||typ[i]==81||typ[i]==83){bits[i]=1<<gates.size();gates.push_back(i);mask.set(i);}
        }
        vector<vector<int>> requirements(n);
        for(auto& paths:requirements){
            int length;input>>length;paths.resize(length);for(int &p:paths)input>>p;
        }
        int size=1<<gates.size();table.resize(size);
        vector<int> relevant;
        for(int i=0;i<n;i++)if(owned[i]||typ[i]==27||typ[i]==28||typ[i]==35||typ[i]==36)relevant.push_back(i);
        for(int m=size-1;m>=0;m--){
            int gearA=10+shopAttack,gearD=shopDefense,a=0,d=0,keys=0,gold=0,hp=0,available=0;
            for(int i:relevant){
                bool visible=false;
                for(int req:requirements[i])if((req&m)==req){visible=true;break;}
                int t=typ[i];
                if(visible){
                    int gainA=t==35?5:t==27, gainD=t==36?5:t==28;
                    gearA+=gainA;gearD+=gainD;
                    if(owned[i]){a+=gainA;d+=gainD;keys+=t==21;hp+=300*(t==31);available|=bits[i];}
                }
                if(owned[i] && (bits[i]&m)){keys-=t==81;gold+=t>=200;}
            }
            for(int j=0;j<(int)prices.size();j++){
                auto p=prices[j];table[m].v[j]=hp+a*p.attack+d*p.defense+keys*p.key+gold*p.gold;
            }
            for(int options=available&~m;options;options&=options-1){
                int bit=__builtin_ctz(options),k=gates[bit];
                int loss=k==warden?0:cost(typ[k],gearA,gearD);
                auto&after=table[m|(1<<bit)];
                for(int j=0;j<(int)prices.size();j++)table[m].v[j]=max(table[m].v[j],after.v[j]-loss);
            }
        }
    }
};
vector<Group> groups;
vector<vector<Group>> alternate;
void prepare(const char* file){
    for(auto b:buys){
        if(b.option==0)shopHealth+=b.bonus;
        if(b.option==1)shopAttack+=b.bonus;
        if(b.option==2)shopDefense+=b.bonus;
        if(b.option==3)shopKeys++;
        spent=b.threshold;
    }
    for(int j=0;j<(int)prices.size();j++){
        auto p=prices[j];int term=-100000,noBoss=-100000;
        for(int a=10+shopAttack;a<=27+shopAttack;a++)for(int d=shopDefense;d<=17+shopDefense;d++){
            int off=-(a-10-shopAttack)*p.attack-(d-shopDefense)*p.defense;
            term=max(term,off-cost(222,a,d));noBoss=max(noBoss,off);
        }
        int base=150+shopHealth+shopKeys*p.key-spent*p.gold;
        bossConst.v[j]=base+term;bossDeadConst.v[j]=base+noBoss;
    }
    ifstream g(file);int count;g>>count;groups.resize(count);
    for(auto& grp:groups){
        int l;g>>l;while(l--){int i;g>>i;grp.members.push_back(i);}grp.build();
    }
    const char* projectionPath=getenv("TT_PATTERNS");
    if(projectionPath){
        ifstream in(projectionPath);int layouts;
        if(!(in>>layouts))throw runtime_error("cannot read TT_PATTERNS");
        alternate.resize(layouts);
        for(auto& layout:alternate){
            int count;in>>count;layout.resize(count);
            for(auto& grp:layout){
                int length;in>>length;grp.members.resize(length);for(int&i:grp.members)in>>i;
                grp.projected(in);
            }
        }
    }
}
int bound(const State&s){
    int paid=0;for(auto b:buys)if(b.option==0&&s.money>=b.threshold)paid+=b.bonus;
    int loss=150+paid+300*s.pots-s.hp;
    const bool killed=s.done.has(warden);
    int upper=100000;
    auto addLayout=[&](const vector<Group>&layout){
        Bounds b=killed?bossDeadConst:bossConst;
        for(auto&g:layout){
            const auto& v=g.table[g.idx(s)];
            for(int j=0;j<(int)prices.size();j++)b.v[j]+=v.v[j];
        }
        for(int j=0;j<(int)prices.size();j++)upper=min(upper,b.v[j]-loss);
    };
    for(auto&layout:alternate){addLayout(layout);if(upper<=incumbent)return upper;}
    addLayout(groups);return upper;
}
struct Pending{ State s; int ub;};
#ifndef BOUNDS_ONLY
int main(int argc,char**argv){
    if(argc<8)return 2;
    ifstream graph(argv[1]);cin.rdbuf(graph.rdbuf());load();setPolicy(argv[3]);prepare(argv[2]);
    width=stoi(argv[4]);incumbent=stoi(argv[5]);dest=argv[6];
    int maxDepth=stoi(argv[7]);int omitted=0;
    vector<int> prefix;
    if(argc>8){ifstream p(argv[8]);int k;while(p>>k)prefix.push_back(k);}
    State init;init.front=start;collect(init);
    for(int k:prefix){
        if(init.done.has(k))continue;
        if(!init.front.has(k)||cost(typ[k],init.atk,init.def)>=init.hp||(typ[k]==81&&!init.ky)||(typ[k]==83&&!init.kr))return 3;
        take(init,k);int h=history.size();history.push_back({init.came,k});init.came=h;collect(init);
    }
    vector<Pending> layer{{init,bound(init)}};long long expanded=0;
    cerr<<"initial upper "<<layer[0].ub<<" policy "<<policy<<"\n";
    for(int depth=0;!layer.empty();depth++){
        if(depth>=maxDepth){for(auto&p:layer)omitted=max(omitted,p.ub);break;}
        vector<Pending> cs;unordered_map<Mask,int,Hash> loc;loc.reserve(layer.size()*5);
        for(auto& parent:layer){
            const State&s=parent.s;
            if(parent.ub<=incumbent)continue;
            if(s.money>=spent && s.front.has(goal))record(s,-1,s.hp);
            if(s.front.has(warden)&&s.money+1>=spent){
                int c=cost(222,s.atk,s.def);
                if(c<s.hp){State end=s;take(end,warden);record(s,warden,end.hp);}
            }
            expanded++;
            for(int w=0;w<3;w++)for(Word bits=s.front.a[w];bits;bits&=bits-1){
                int k=64*w+__builtin_ctzll(bits),t=typ[k];
                if(t==89 || (t==81&&!s.ky) || (t==83&&!s.kr) || cost(t,s.atk,s.def)>=s.hp)continue;
                State child=s;take(child,k);collect(child);child.chosen=k;
                auto it=loc.find(child.done);
                if(it!=loc.end()){
                    auto&old=cs[it->second];
                    if(child.hp>old.s.hp){old.ub+=child.hp-old.s.hp;old.s=child;}
                    continue;
                }
                int ub=bound(child);
                if(ub<=incumbent)continue;
                loc.emplace(child.done,cs.size());cs.push_back({child,ub});
            }
        }
        if(width && (int)cs.size()>width){
            auto order=[](const Pending&a,const Pending&b){return a.ub>b.ub;};
            nth_element(cs.begin(),cs.begin()+width,cs.end(),order);
            omitted=max(omitted,cs[width].ub);cs.resize(width);
        }
        for(auto&p:cs){int h=history.size();history.push_back({p.s.came,p.s.chosen});p.s.came=h;}
        layer.swap(cs);
        if(depth%5==0 || layer.empty()){int hi=0;for(auto&p:layer)hi=max(hi,p.ub);
            cerr<<depth<<" live "<<layer.size()<<" bound "<<hi<<" best "<<incumbent<<" omitted "<<omitted<<"\n";}
    }
    int ub=max(incumbent,omitted);
    cerr<<"policy "<<policy<<" expanded "<<expanded<<" floor "<<incumbent<<" upper "<<ub<<"\n";
    ofstream summary(dest+".bounds.json");summary<<"{\"policy\":\""<<policy<<"\",\"expanded\":"<<expanded
      <<",\"cutoff\":"<<incumbent<<",\"omittedUpper\":"<<omitted<<",\"upper\":"<<ub<<",\"width\":"<<width<<"}\n";
    return 0;
}
#endif
